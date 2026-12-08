import { comandosDoPlano, localizarParedeNoPonto, planejarPontoNaParede, type NivelAltura } from '@hestia/engine';
import { familiaDaBiblioteca, type Id, type ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { iniciarInsercaoBloco, useInsercaoBloco, type ContextoConfirmacaoBloco } from '../viewport/inserirBloco.ts';

/*
 * Ponto elétrico (M51): tomada, interruptor, TV, dados, telefone e sensor entram na parede DENTRO de uma caixa.
 *
 * A colocação ao vivo é a mesma da Biblioteca (`iniciarInsercaoBloco`): prévia com encaixe na parede, R gira, Esc
 * cancela. A diferença é o gancho `aoConfirmar`: em vez de gravar só o dispositivo, ele pede ao motor
 * (`planejarPontoNaParede`) o plano completo (caixa nova ou existente, altura da nota de projeto) e grava tudo numa
 * única transação, desfeita com um só Ctrl+Z. O programa NUNCA sugere pontos: só age sob clique do usuário.
 *
 * Teclas na hora do clique: Ctrl = não agrupar (caixa nova); Alt = altura de bancada; Shift = empilhar na caixa
 * existente (e continuar colocando); Alt+Shift = altura alta.
 */

export type ItemPontoEletrico =
  | 'pontoTomada' | 'pontoTomadaDupla' | 'pontoTomadaEspecifica' | 'pontoInterruptor' | 'pontoInterruptorParalelo'
  | 'pontoTv' | 'pontoDados' | 'pontoTelefone' | 'pontoSensor';

export interface DefinicaoPontoEletrico {
  id: ItemPontoEletrico;
  familiaId: Id;
  tipoId?: Id;
  pt: string;
  en: string;
}

/** Itens do menu "Ponto elétrico", na ordem em que aparecem. */
export const ITENS_PONTO_ELETRICO: readonly DefinicaoPontoEletrico[] = [
  { id: 'pontoTomada', familiaId: 'fam_tomada_2p_t', pt: 'Tomada', en: 'Outlet' },
  { id: 'pontoTomadaDupla', familiaId: 'fam_tomada_dupla', pt: 'Tomada dupla', en: 'Double outlet' },
  { id: 'pontoTomadaEspecifica', familiaId: 'fam_tomada_especifica', pt: 'Tomada de uso específico', en: 'Dedicated outlet' },
  { id: 'pontoInterruptor', familiaId: 'fam_interruptor_simples', pt: 'Interruptor', en: 'Switch' },
  { id: 'pontoInterruptorParalelo', familiaId: 'fam_interruptor_paralelo', pt: 'Interruptor paralelo', en: 'Three-way switch' },
  { id: 'pontoTv', familiaId: 'fam_ponto_tv', pt: 'Ponto de TV', en: 'TV point' },
  { id: 'pontoDados', familiaId: 'fam_ponto_dados', pt: 'Ponto de dados', en: 'Data point' },
  { id: 'pontoTelefone', familiaId: 'fam_ponto_telefone', pt: 'Ponto de telefone', en: 'Phone point' },
  { id: 'pontoSensor', familiaId: 'fam_sensor_presenca', pt: 'Sensor de presença', en: 'Presence sensor' },
];

export function definicaoDoPonto(id: ItemPontoEletrico): DefinicaoPontoEletrico {
  return ITENS_PONTO_ELETRICO.find((d) => d.id === id)!;
}

export interface TeclasDoPonto {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

/** Teclas → opções do plano: Ctrl não agrupa; Alt bancada; Alt+Shift alta; Shift (sem Alt) empilha. */
export function opcoesDasTeclas(t: TeclasDoPonto): { agrupar: boolean; nivelAltura: NivelAltura; empilhar: boolean } {
  const nivelAltura: NivelAltura = t.alt && t.shift ? 'alta' : t.alt ? 'media' : 'padrao';
  return { agrupar: !t.ctrl, nivelAltura, empilhar: t.shift && !t.alt };
}

const teclas: TeclasDoPonto = { ctrl: false, alt: false, shift: false };
let escutando = false;

function lerTeclas(e: KeyboardEvent): void {
  teclas.ctrl = e.ctrlKey || e.metaKey;
  teclas.alt = e.altKey;
  teclas.shift = e.shiftKey;
}

function escutarTeclas(): void {
  if (escutando || typeof window === 'undefined') return;
  escutando = true;
  window.addEventListener('keydown', lerTeclas, true);
  window.addEventListener('keyup', lerTeclas, true);
  const parar = useInsercaoBloco.subscribe((s) => {
    if (s.ativo) return;
    window.removeEventListener('keydown', lerTeclas, true);
    window.removeEventListener('keyup', lerTeclas, true);
    escutando = false;
    teclas.ctrl = teclas.alt = teclas.shift = false;
    parar();
  });
}

/** Grava o ponto na parede sob o cursor. Devolve o id do dispositivo ou `null` (com o motivo na barra de estado). */
export function gravarPontoEletrico(def: DefinicaoPontoEletrico, ctx: ContextoConfirmacaoBloco, t: TeclasDoPonto = teclas): Id | null {
  const alvo = ctx.pontoNaParede ?? ctx.ponto;
  const achada = localizarParedeNoPonto(ctx.store.project, ctx.levelId, alvo);
  if (!achada) {
    useUi.setState({ status: 'Leve o cursor até uma parede reta para colocar o ponto.' });
    return null;
  }
  const o = opcoesDasTeclas(t);
  const plano = planejarPontoNaParede(ctx.store.project, {
    familiaId: ctx.familia.id,
    ...(def.tipoId ? { tipoId: def.tipoId } : {}),
    paredeId: achada.paredeId,
    posicaoAoLongo: achada.posicaoAoLongo,
    nivelId: ctx.levelId,
    lado: achada.lado,
    agrupar: o.agrupar,
    nivelAltura: o.nivelAltura,
    empilhar: o.empilhar,
  });
  if (!plano.ok || !plano.dispositivoId) {
    useUi.setState({ status: plano.motivo ?? 'Não foi possível colocar o ponto aqui.' });
    return null;
  }
  ctx.store.transaction(`Ponto elétrico: ${def.pt}`, () => {
    for (const c of comandosDoPlano(plano)) ctx.store.exec(c);
  });
  const aviso = plano.avisos[0];
  useUi.setState((s) => ({
    selection: [plano.dispositivoId!],
    selectedLevel: null,
    status: aviso ?? (plano.agrupou ? `${def.pt} colocado na caixa existente.` : `${def.pt} colocado em caixa nova.`),
    previewTick: s.previewTick + 1,
  }));
  return plano.dispositivoId;
}

/** A família do item existe na biblioteca ou no projeto? (as de M50 podem faltar numa base antiga) */
export function familiaDoPontoDisponivel(def: DefinicaoPontoEletrico, store: ProjectStore = editor.store): boolean {
  return Boolean(store.project.componentFamilies?.[def.familiaId] ?? familiaDaBiblioteca(def.familiaId));
}

/** Entra na colocação ao vivo do ponto escolhido. `false` quando a família não existe. */
export function iniciarPontoEletrico(id: ItemPontoEletrico, store: ProjectStore = editor.store): boolean {
  const def = definicaoDoPonto(id);
  if (!familiaDoPontoDisponivel(def, store)) {
    useUi.setState({ status: `Família não encontrada: ${def.familiaId}.` });
    return false;
  }
  const ok = iniciarInsercaoBloco(def.familiaId, 'clique', store, {
    ...(def.tipoId ? { tipoId: def.tipoId } : {}),
    aoConfirmar: (ctx) => gravarPontoEletrico(def, ctx),
  });
  if (ok) {
    escutarTeclas();
    useUi.setState({ status: `${def.pt}: clique na parede · Ctrl caixa nova · Alt bancada · Shift empilha · Esc cancela` });
  }
  return ok;
}
