/**
 * Dono do teclado e do ponteiro da view Render (F1.12/W28-C3; `UI §6.3/§6.4`).
 *
 * Navegação **livre**, no estilo Enscape: não há alternância órbita/voo. O botão esquerdo orbita,
 * o direito olha, o do meio desloca; `W/A/S/D` andam e `Q/E` descem/sobem a qualquer momento; a roda
 * e `+`/`−` aproximam. Duplo clique vai ao ponto sob o mouse, `F` enquadra, `Home` repõe, Ctrl+1…9
 * grava a vista e 1…9 volta a ela — tudo com transição suave (`transicao.ts`).
 *
 * Regras que este módulo garante:
 * - o canvas só captura teclas quando está **focado**; ao abrir a view o foco vai para ele;
 * - em `input`/`select`/`textarea`/`contenteditable`/slider nenhuma tecla de navegação dispara;
 * - `W` é consumido aqui com `preventDefault`/`stopPropagation` em fase de captura: o handler global
 *   do editor não vê (`T-V1-037`); atalhos globais (`Ctrl+S`, `Ctrl+Z`, `Ctrl+Y`) passam intactos;
 * - o movimento e a transição rodam em `aoQuadro(dt)` (a view chama no rAF) e a câmera sai por
 *   `aoCamera`, sem React e sem `setState` por quadro.
 */

import type { SceneCamera, Vec3 } from '@hestia/plugin-api';
import type { RenderNavMode } from '../session/types.ts';
import {
  enquadrarCaixa,
  orbitar,
  orbitarPorAngulo,
  panOrbita,
  subtrair,
  vec3,
  zoomOrbita,
  comprimento,
  escalar,
  SENSIBILIDADE_ORBITA,
  type Caixa3,
} from './orbit.ts';
import { baseDaCamera, multiplicadorDeVelocidade, olhar, velocidadeSuavizada, voarInercial, VELOCIDADE_MAX, VELOCIDADE_MIN, VELOCIDADE_PADRAO } from './fly.ts';
import { inerciaParada, passoInercia, TAU_INERCIA_MS, type EstadoInercia } from './inercia.ts';
import { deslocarComPiso, elevarAoPiso, type OpcoesPiso } from './piso.ts';
import { atalhoCeuDoEvento, type FaseCeu, type TipoCeu } from './atalhosCeu.ts';
import { cameraParaPonto, DISTANCIA_AO_PONTO, type OpcoesIrAoPonto } from './ponto.ts';
import { TransicaoCamera, DURACAO_TRANSICAO_MS } from './transicao.ts';
import { NAVEGACAO_ENSCAPE, TECLAS_FERRAMENTA, TECLAS_MOVIMENTO, TECLAS_NAVEGACAO, slotDeTecla } from './navegacao.ts';
import { emCampoEditavel, teclaDe, type AlvoCamera, type EventoClique, type EventoPonteiro, type EventoRoda, type EventoTecla, type JanelaCamera } from './eventos.ts';

export { emCampoEditavel, TECLAS_FERRAMENTA, TECLAS_NAVEGACAO, NAVEGACAO_ENSCAPE };
export type { AlvoCamera, EventoClique, EventoPonteiro, EventoRoda, EventoTecla, JanelaCamera };

export interface OpcoesEntrada extends OpcoesPiso, OpcoesIrAoPonto {
  /** τ da inércia ao soltar o botão/tecla (ms); `0` desliga. */
  tauMs?: number;
  /** Duração da transição de `F`/Home/duplo clique/vistas (ms); padrão 600. */
  transicaoMs?: number;
  /** Relógio monotônico (ms) para a velocidade angular do arrasto; testes injetam um falso. */
  agora?: () => number;
}

export interface AcoesEntradaCamera {
  camera(): SceneCamera;
  modo(): RenderNavMode;
  cameraInicial(): SceneCamera;
  caixa(): Caixa3 | null;
  aoCamera(camera: SceneCamera): void;
  aoModo(modo: RenderNavMode): void;
  aoPausar(): void;
  aoGaleria(): void;
  aoCapturar(): void;
  aoAjuda(): void;
  /** `Esc`: a view decide entre cancelar a transição, fechar a galeria ou voltar de `done`. */
  aoEscapar(): void;
  /** A view liga o rAF quando há movimento/transição para animar. */
  aoAtividade?(): void;
  /** Razão de aspecto do canvas (largura/altura), para `F`. */
  aspecto?(): number;
  /** Duplo clique: ponto do mundo sob o pixel (o palco implementa com o raycast da cena). */
  pick?(clientX: number, clientY: number): Vec3 | null;
  /** Ctrl+1…9: grava a pose atual na vista do projeto. */
  aoSalvarVista?(slot: number): void;
  /** 1…9: pose da vista salva, ou `null` se o slot está vazio. */
  vistaSalva?(slot: number): SceneCamera | null;
  /**
   * Ajuste ao vivo de hora/data/norte com Shift + botão direito (W16c). Presente = a combinação
   * consome o arrasto e a câmera não se move; `px` é o acumulado desde o `pointerdown`.
   */
  aoCeu?: (fase: FaseCeu, tipo: TipoCeu, px: number) => void;
}

const PASSO_ZOOM = 140;
const PASSO_OLHAR = 0.035;
const SENSIBILIDADE_VOO = 0.003;
/** Velocidade angular/linear abaixo da qual a inércia já parou (m/s ou rad/s). */
const INERCIA_PARADA = 1e-4;
/** Intervalo nominal entre eventos de ponteiro quando o relógio não avançou (ms). */
const INTERVALO_NOMINAL_PONTEIRO_MS = 1000 / 60;

const relogioPadrao = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Estado da entrada: foco, botões e teclas pressionadas. Sem DOM obrigatório (testável). */
export class EntradaCamera {
  private modoAtual: RenderNavMode;
  private focado = false;
  private arrastando: 'orbita' | 'pan' | 'olhar' | 'ceu' | null = null;
  private ceu: { tipo: TipoCeu; px: number } | null = null;
  private ultimoX = 0;
  private ultimoY = 0;
  private ponteiro = -1;
  private alturaViewport = 1080;
  private teclas = new Set<string>();
  private shift = false;
  private alt = false;
  private velocidade = VELOCIDADE_PADRAO;
  private velocidadeAtual = 0;
  private inerciaVoo = vec3();
  private inerciaOrbita: EstadoInercia = inerciaParada();
  private instantePonteiro: number | null = null;
  private readonly transicao: TransicaoCamera;
  private readonly tauMs: number;
  private readonly piso: OpcoesPiso;
  private readonly agora: () => number;
  private alvoMontado: AlvoCamera | null = null;
  private ouvintes: Array<{ alvo: AlvoCamera | JanelaCamera; tipo: string; fn: (evento: never) => void; opcoes?: unknown }> = [];

  constructor(
    private readonly acoes: AcoesEntradaCamera,
    modoInicial: RenderNavMode = 'fly',
    opcoes: OpcoesEntrada = {},
  ) {
    this.modoAtual = modoInicial;
    this.tauMs = opcoes.tauMs ?? TAU_INERCIA_MS;
    this.piso = { alturaMin: opcoes.alturaMin, pisoZ: opcoes.pisoZ };
    this.agora = opcoes.agora ?? relogioPadrao;
    this.transicao = new TransicaoCamera(opcoes.transicaoMs ?? DURACAO_TRANSICAO_MS);
  }

  modo(): RenderNavMode {
    return this.modoAtual;
  }

  velocidadeBase(): number {
    return this.velocidade;
  }

  /** Ajusta a velocidade base (m/s) sem perder a pose (F2.9). */
  definirVelocidadeBase(velocidade: number): void {
    if (!Number.isFinite(velocidade)) return;
    this.velocidade = Math.max(VELOCIDADE_MIN, Math.min(VELOCIDADE_MAX, velocidade));
  }

  temFoco(): boolean {
    return this.focado;
  }

  /** Compatibilidade com a casca: a navegação é única; o modo não altera o comportamento. */
  definirModo(modo: RenderNavMode): void {
    if (modo === this.modoAtual) return;
    this.modoAtual = modo;
    this.acoes.aoModo(modo);
  }

  definirFoco(focado: boolean): void {
    this.focado = focado;
    if (!focado) this.soltarTudo();
  }

  definirAlturaViewport(altura: number): void {
    if (Number.isFinite(altura) && altura > 0) this.alturaViewport = altura;
  }

  /** `Esc`/perda de foco: nenhuma tecla fica presa e a transição é cancelada (`E6`). */
  soltarTudo(): void {
    this.encerrarCeu();
    this.teclas.clear();
    this.shift = false;
    this.alt = false;
    this.arrastando = null;
    this.instantePonteiro = null;
    this.velocidadeAtual = 0;
    this.inerciaVoo = vec3();
    this.inerciaOrbita = inerciaParada();
    this.transicao.cancelar();
  }

  /** `true` quando há animação a avançar (transição, tecla de movimento ou inércia). */
  precisaQuadro(): boolean {
    return (
      this.transicao.ativa() ||
      this.teclas.size > 0 ||
      this.velocidadeAtual > INERCIA_PARADA ||
      comprimento(this.inerciaVoo) > INERCIA_PARADA ||
      comprimento(this.inerciaOrbita.velocidade) > INERCIA_PARADA
    );
  }

  aoKeyDown(evento: EventoTecla): boolean {
    if (evento.key === 'Shift') this.shift = true;
    if (evento.key === 'Alt') this.alt = true;
    if (emCampoEditavel(evento.target)) return false;
    if (!this.focado) return false;
    const tecla = teclaDe(evento);
    const ctrl = evento.ctrlKey === true || evento.metaKey === true;

    if (ctrl) {
      const slot = slotDeTecla(tecla);
      if (slot !== null) {
        evento.preventDefault();
        evento.stopPropagation();
        this.transicao.cancelar();
        this.acoes.aoSalvarVista?.(slot);
        return true;
      }
      if (tecla === 'enter') {
        evento.preventDefault();
        evento.stopPropagation();
        this.acoes.aoCapturar();
        return true;
      }
      // Ctrl+S/Z/Y continuam do app (`UI §6.4`).
      return false;
    }

    let consumida = TECLAS_NAVEGACAO.has(tecla) || TECLAS_FERRAMENTA.has(tecla);
    const slot = slotDeTecla(tecla);
    if (slot !== null) {
      const pose = this.acoes.vistaSalva?.(slot) ?? null;
      if (pose) this.iniciarTransicao(pose);
    } else if (tecla === 'f') this.enquadrar();
    else if (tecla === 'home') this.iniciarTransicao(this.acoes.cameraInicial());
    else if (tecla === 'p') this.acoes.aoPausar();
    else if (tecla === 'g') this.acoes.aoGaleria();
    else if (tecla === '?') this.acoes.aoAjuda();
    else if (tecla === 'escape') {
      if (this.transicao.ativa()) this.transicao.cancelar();
      else this.acoes.aoEscapar();
    } else if (tecla === 'arrowleft' || tecla === 'arrowright' || tecla === 'arrowup' || tecla === 'arrowdown') {
      this.olharPorTecla(tecla);
    } else if (tecla === '+' || tecla === '=') {
      this.zoom(-PASSO_ZOOM);
    } else if (tecla === '-' || tecla === '_') {
      this.zoom(PASSO_ZOOM);
    } else if (TECLAS_MOVIMENTO.has(tecla)) {
      this.teclas.add(tecla);
      this.acoes.aoAtividade?.();
    } else if (!TECLAS_FERRAMENTA.has(tecla)) {
      consumida = false;
    }

    if (consumida) {
      evento.preventDefault();
      evento.stopPropagation();
      evento.stopImmediatePropagation?.();
    }
    return consumida;
  }

  aoKeyUp(evento: EventoTecla): void {
    if (evento.key === 'Shift') this.shift = false;
    if (evento.key === 'Alt') this.alt = false;
    const tecla = teclaDe(evento);
    this.teclas.delete(tecla);
    if (emCampoEditavel(evento.target) || !this.focado) return;
    if (TECLAS_NAVEGACAO.has(tecla)) {
      evento.preventDefault();
      evento.stopPropagation();
    }
  }

  aoPonteiroDown(evento: EventoPonteiro): void {
    if (emCampoEditavel(evento.target)) return;
    if (evento.button !== 0 && evento.button !== 1 && evento.button !== 2) return;
    this.transicao.cancelar();
    this.ultimoX = evento.clientX;
    this.ultimoY = evento.clientY;
    this.ponteiro = evento.pointerId ?? -1;
    if (this.ponteiro >= 0) this.alvoMontado?.setPointerCapture?.(this.ponteiro);
    const atalho = this.acoes.aoCeu ? atalhoCeuDoEvento(evento) : null;
    if (atalho) {
      // W16c: o gesto de céu consome o arrasto; a câmera fica parada até soltar.
      this.arrastando = 'ceu';
      this.ceu = { tipo: atalho.tipo, px: 0 };
      this.acoes.aoCeu?.('inicio', atalho.tipo, 0);
      evento.preventDefault?.();
      evento.stopPropagation?.();
      return;
    }
    this.arrastando = evento.button === 2 ? 'olhar' : evento.button === 0 ? 'orbita' : 'pan';
    this.instantePonteiro = this.agora();
    this.inerciaOrbita = inerciaParada();
    this.acoes.aoAtividade?.();
    evento.preventDefault?.();
  }

  aoPonteiroMove(evento: EventoPonteiro): void {
    if (!this.arrastando) return;
    const dx = evento.clientX - this.ultimoX;
    const dy = evento.clientY - this.ultimoY;
    if (dx === 0 && dy === 0) return;
    this.ultimoX = evento.clientX;
    this.ultimoY = evento.clientY;
    if (this.arrastando === 'ceu' && this.ceu) {
      this.ceu.px += dx;
      this.acoes.aoCeu?.('arrasto', this.ceu.tipo, this.ceu.px);
      evento.preventDefault?.();
      evento.stopPropagation?.();
      return;
    }
    const agora = this.agora();
    const intervaloMs =
      this.instantePonteiro === null
        ? INTERVALO_NOMINAL_PONTEIRO_MS
        : Math.max(agora - this.instantePonteiro, INTERVALO_NOMINAL_PONTEIRO_MS / 4);
    this.instantePonteiro = agora;
    const camera = this.acoes.camera();
    if (this.arrastando === 'orbita') {
      const dAzimute = -dx * SENSIBILIDADE_ORBITA;
      const dElevacao = dy * SENSIBILIDADE_ORBITA;
      this.acoes.aoCamera(orbitar(camera, dx, dy, this.piso));
      this.inerciaOrbita = {
        velocidade: escalar(vec3(dAzimute, dElevacao, 0), 1000 / intervaloMs),
        deslocamento: vec3(),
      };
    } else if (this.arrastando === 'pan') this.acoes.aoCamera(panOrbita(camera, dx, dy, this.alturaViewport, this.piso));
    else this.acoes.aoCamera(olhar(camera, -dx * SENSIBILIDADE_VOO, -dy * SENSIBILIDADE_VOO));
    evento.preventDefault?.();
  }

  aoPonteiroUp(evento?: EventoPonteiro): void {
    this.encerrarCeu();
    this.arrastando = null;
    this.ponteiro = -1;
    this.instantePonteiro = null;
    if (evento) evento.preventDefault?.();
  }

  /** Solta o botão (ou perde o foco): entrega o `px` final e encerra o gesto de céu. */
  private encerrarCeu(): void {
    const ceu = this.ceu;
    if (!ceu) return;
    this.ceu = null;
    this.acoes.aoCeu?.('fim', ceu.tipo, ceu.px);
  }

  /** Duplo clique: aproxima até `DISTANCIA_AO_PONTO` do ponto atingido, olhando para ele. */
  aoDuploClique(evento: EventoClique): boolean {
    if (emCampoEditavel(evento.target)) return false;
    const ponto = this.acoes.pick?.(evento.clientX, evento.clientY);
    if (!ponto) return false;
    this.iniciarTransicao(cameraParaPonto(this.acoes.camera(), ponto, { ...this.piso, distancia: DISTANCIA_AO_PONTO }));
    evento.preventDefault?.();
    evento.stopPropagation?.();
    return true;
  }

  aoRoda(evento: EventoRoda): void {
    if (emCampoEditavel(evento.target)) return;
    evento.preventDefault?.();
    this.transicao.cancelar();
    const camera = this.acoes.camera();
    this.acoes.aoCamera(zoomOrbita(camera, evento.deltaY, { ...this.piso, distanciaMin: camera.near * 2 }));
  }

  /**
   * Um quadro da navegação (a view chama no rAF). A transição tem prioridade; depois o voo livre
   * (WASD) e a inércia da órbita continuam até parar. `dtMs` é limitado pela view.
   */
  aoQuadro(dtMs: number): void {
    if (!this.focado || this.arrastando || !(dtMs > 0)) return;
    if (this.transicao.ativa()) {
      const pose = this.transicao.aoQuadro(dtMs);
      if (pose) this.acoes.aoCamera(pose);
      return;
    }
    const camera = this.acoes.camera();
    const corrigida = elevarAoPiso(camera, { ...this.piso, moverAlvo: true });
    if (corrigida !== camera) this.acoes.aoCamera(corrigida);
    if (this.teclas.size > 0 || this.velocidadeAtual > INERCIA_PARADA || comprimento(this.inerciaVoo) > INERCIA_PARADA) {
      this.quadroVoo(dtMs);
      return;
    }
    this.quadroOrbita(dtMs);
  }

  private quadroVoo(dtMs: number): void {
    const camera = this.acoes.camera();
    const eixos = {
      frente: (this.teclas.has('w') ? 1 : 0) - (this.teclas.has('s') ? 1 : 0),
      direita: (this.teclas.has('d') ? 1 : 0) - (this.teclas.has('a') ? 1 : 0),
      cima: (this.teclas.has('e') ? 1 : 0) - (this.teclas.has('q') ? 1 : 0),
    };
    const pressionado = eixos.frente !== 0 || eixos.direita !== 0 || eixos.cima !== 0;
    if (!pressionado && comprimento(this.inerciaVoo) < INERCIA_PARADA) {
      this.inerciaVoo = vec3();
      this.velocidadeAtual = 0;
      return;
    }
    if (pressionado) {
      const alvo = this.velocidade * multiplicadorDeVelocidade(this.shift, this.alt);
      this.velocidadeAtual = velocidadeSuavizada(this.velocidadeAtual || alvo, alvo, dtMs);
    }
    const resultado = voarInercial(
      camera,
      { velocidade: this.inerciaVoo, deslocamento: vec3() },
      eixos,
      dtMs / 1000,
      this.velocidadeAtual,
      { ...this.piso, tauMs: this.tauMs },
    );
    this.inerciaVoo = resultado.estado.velocidade;
    this.velocidadeAtual = comprimento(this.inerciaVoo);
    if (resultado.camera !== camera) this.acoes.aoCamera(resultado.camera);
  }

  private quadroOrbita(dtMs: number): void {
    if (comprimento(this.inerciaOrbita.velocidade) < INERCIA_PARADA) {
      this.inerciaOrbita = inerciaParada();
      return;
    }
    const camera = this.acoes.camera();
    const passo = passoInercia(this.inerciaOrbita, vec3(), dtMs / 1000, this.tauMs);
    this.inerciaOrbita = passo;
    if (comprimento(passo.deslocamento) < 1e-12) return;
    const girada = orbitarPorAngulo(camera, passo.deslocamento.x, passo.deslocamento.y);
    const { camera: movida } = deslocarComPiso(camera, subtrair(girada.position, camera.position), {
      ...this.piso,
      moverAlvo: false,
    });
    this.acoes.aoCamera({ ...girada, position: movida.position });
  }

  /** Registra os eventos no canvas e na janela (captura de teclado). */
  montar(alvo: AlvoCamera, janela: JanelaCamera): void {
    if (this.alvoMontado) return;
    this.alvoMontado = alvo;
    if (alvo.ownerDocument && alvo.ownerDocument.activeElement === alvo) this.focado = true;
    this.escutar(alvo, 'pointerdown', (e) => this.aoPonteiroDown(e as EventoPonteiro));
    this.escutar(alvo, 'pointermove', (e) => this.aoPonteiroMove(e as EventoPonteiro));
    this.escutar(alvo, 'pointerup', (e) => this.aoPonteiroUp(e as EventoPonteiro));
    this.escutar(alvo, 'pointercancel', () => this.aoPonteiroUp());
    this.escutar(alvo, 'wheel', (e) => this.aoRoda(e as EventoRoda), { passive: false });
    this.escutar(alvo, 'dblclick', (e) => this.aoDuploClique(e as EventoClique));
    this.escutar(alvo, 'focus', () => this.definirFoco(true));
    this.escutar(alvo, 'blur', () => this.definirFoco(false));
    this.escutar(janela, 'keydown', (e) => this.aoKeyDown(e as EventoTecla), true);
    this.escutar(janela, 'keyup', (e) => this.aoKeyUp(e as EventoTecla), true);
    this.escutar(janela, 'blur', () => this.soltarTudo());
  }

  desmontar(): void {
    for (const ouvinte of this.ouvintes) {
      ouvinte.alvo.removeEventListener?.(ouvinte.tipo, ouvinte.fn, ouvinte.opcoes);
    }
    this.ouvintes = [];
    this.alvoMontado = null;
    this.soltarTudo();
  }

  private escutar(alvo: AlvoCamera | JanelaCamera, tipo: string, fn: (evento: never) => void, opcoes?: unknown): void {
    (alvo as AlvoCamera).addEventListener(tipo, fn, opcoes);
    this.ouvintes.push({ alvo, tipo, fn, opcoes });
  }

  private iniciarTransicao(para: SceneCamera): void {
    this.teclas.clear();
    this.velocidadeAtual = 0;
    this.inerciaVoo = vec3();
    this.inerciaOrbita = inerciaParada();
    this.transicao.iniciar(this.acoes.camera(), para);
    this.acoes.aoAtividade?.();
  }

  private enquadrar(): void {
    const caixa = this.acoes.caixa();
    if (caixa) this.iniciarTransicao(enquadrarCaixa(this.acoes.camera(), caixa, this.acoes.aspecto?.() ?? 16 / 9, this.piso));
  }

  private zoom(deltaY: number): void {
    this.transicao.cancelar();
    this.acoes.aoCamera(zoomOrbita(this.acoes.camera(), deltaY, this.piso));
  }

  private olharPorTecla(tecla: string): void {
    const camera = this.acoes.camera();
    const dyaw = tecla === 'arrowleft' ? -PASSO_OLHAR : tecla === 'arrowright' ? PASSO_OLHAR : 0;
    const dpitch = tecla === 'arrowup' ? PASSO_OLHAR : tecla === 'arrowdown' ? -PASSO_OLHAR : 0;
    this.transicao.cancelar();
    this.acoes.aoCamera(olhar(camera, dyaw, dpitch));
  }
}

/** Cria a entrada e monta no canvas; devolve o controlador para a view desmontar. */
export function montarEntradaCamera(
  alvo: AlvoCamera,
  janela: JanelaCamera,
  acoes: AcoesEntradaCamera,
  modoInicial: RenderNavMode = 'fly',
  opcoes: OpcoesEntrada = {},
): EntradaCamera {
  const entrada = new EntradaCamera(acoes, modoInicial, opcoes);
  entrada.montar(alvo, janela);
  return entrada;
}

/** Base da câmera exposta para o HUD (velocidade/direção sem recalcular no componente). */
export function baseParaHud(camera: SceneCamera): ReturnType<typeof baseDaCamera> {
  return baseDaCamera(camera);
}
