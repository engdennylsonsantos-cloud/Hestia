/**
 * Testes do retângulo da área de render (r02).
 *
 * O repositório roda vitest em ambiente `node`, sem jsdom (convenção de `RenderStage.test.ts` /
 * `PROGRESSO-UNID B4`): o núcleo do hook — `iniciarObservadorRetangulo` — recebe um
 * `AmbienteViewportRect` injetável, então ResizeObserver, rAF, listeners da janela,
 * `devicePixelRatio` e `document.hidden` são **simulados** aqui; o efeito React apenas inicia o
 * observador no montaje e chama `parar()` no desmonte — a limpeza é conferida no penúltimo teste.
 *
 * Valores esperados sempre literais, calculados à mão da ficha.
 */

import { describe, expect, it } from 'vitest';
import {
  iniciarObservadorRetangulo,
  lerViewportRect,
  recortearArea,
  SELETORES_OCLUENTES_PADRAO,
  type AmbienteViewportRect,
  type RectOcluder,
  type ViewportRect,
} from './useViewportRect.ts';

interface Caixa {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** DOM de mentira: um elemento medível + ambiente controlado pelo teste. */
class DomSimulado {
  caixa: Caixa = { left: 8, top: 24, width: 640, height: 360 };
  conectado = true;
  dpr = 1;
  oculto = false;
  /** Retângulos brutos dos oclusores (menus/listas/diálogos por cima da área). */
  oclusoresBrutos: RectOcluder[] = [];
  /** r12/FP-09: caixas por seletor, para simular a coleta do navegador (`oclusoresPadrao`). */
  porSeletor: Record<string, RectOcluder[]> = {};
  readonly emitidos: ViewportRect[] = [];
  desconexoesRo = 0;
  removidos: string[] = [];
  /** Elemento falso: só o que o núcleo lê. */
  readonly elemento: HTMLElement;
  private alcaSeq = 0;
  private quadroPorCancelar = 0;
  private readonly quadros = new Map<number, () => void>();
  private readonly ouvintes = new Map<string, (() => void)[]>();
  private readonly ouvintesDoc = new Map<string, (() => void)[]>();
  private readonly chamadosOclusores: (() => void)[] = [];
  private readonly chamadosDpr: (() => void)[] = [];
  private callbackRo: (() => void) | null = null;

  constructor() {
    this.elemento = { getBoundingClientRect: () => ({ ...this.caixa }) } as unknown as HTMLElement;
    Object.defineProperty(this.elemento, 'isConnected', { get: () => this.conectado });
  }

  ambiente(): AmbienteViewportRect {
    return {
      dpr: () => this.dpr,
      oculto: () => this.oculto,
      quadro: (cb) => {
        const alca = ++this.alcaSeq;
        this.quadros.set(alca, cb);
        return alca;
      },
      desfazerQuadro: (alca) => {
        this.quadros.delete(alca);
        this.quadroPorCancelar = alca;
      },
      observarTamanho: (_el, cb) => {
        this.callbackRo = cb;
        return {
          disconnect: () => {
            this.desconexoesRo += 1;
            this.callbackRo = null;
          },
        };
      },
      ouvir: (nome, cb) => {
        const lista = this.ouvintes.get(nome) ?? [];
        lista.push(cb);
        this.ouvintes.set(nome, lista);
        return () => {
          this.removidos.push(nome);
          this.ouvintes.set(nome, (this.ouvintes.get(nome) ?? []).filter((f) => f !== cb));
        };
      },
      ouvirDocumento: (nome, cb) => {
        const lista = this.ouvintesDoc.get(nome) ?? [];
        lista.push(cb);
        this.ouvintesDoc.set(nome, lista);
        return () => {
          this.removidos.push(`doc:${nome}`);
          this.ouvintesDoc.set(nome, (this.ouvintesDoc.get(nome) ?? []).filter((f) => f !== cb));
        };
      },
      oclusores: () => [...this.oclusoresBrutos],
      observarOclusores: (cb) => {
        this.chamadosOclusores.push(cb);
        return () => {
          this.removidos.push('oclusores');
          this.chamadosOclusores.length = 0;
        };
      },
      ouvirMudancaDpr: (cb) => {
        this.chamadosDpr.push(cb);
        return () => {
          this.removidos.push('dpr');
          this.chamadosDpr.length = 0;
        };
      },
    };
  }

  /**
   * r12/FP-09: como o `oclusoresPadrao` do navegador — varre os seletores canônicos na ordem e
   * concatena as caixas registradas em `porSeletor` (elementos marcados no DOM de mentira).
   */
  oclusoresPorSeletores(): RectOcluder[] {
    const out: RectOcluder[] = [];
    for (const sel of SELETORES_OCLUENTES_PADRAO) out.push(...(this.porSeletor[sel] ?? []));
    return out;
  }

  ambientePorSeletores(): AmbienteViewportRect {
    return { ...this.ambiente(), oclusores: () => this.oclusoresPorSeletores() };
  }

  /** Roda todos os quadros pendentes (o "próximo frame" do rAF simulado). */
  avancarQuadro(): void {
    const pendentes = [...this.quadros.values()];
    this.quadros.clear();
    for (const cb of pendentes) cb();
  }

  /** Resize real: muda a caixa e dispara o ResizeObserver (como o navegador). */
  redimensionar(caixa: Caixa): void {
    this.caixa = caixa;
    this.dispararRo();
  }

  /** Dispara o callback do ResizeObserver sem mudar nada (notificação repetida). */
  dispararRo(): void {
    this.callbackRo?.();
  }

  /** Dispara um evento da janela (`resize`, `scroll`). */
  dispararEvento(nome: string): void {
    for (const cb of this.ouvintes.get(nome) ?? []) cb();
  }

  /** Dispara um evento do documento (`visibilitychange`). */
  dispararEventoDoc(nome: string): void {
    for (const cb of this.ouvintesDoc.get(nome) ?? []) cb();
  }

  /** Um portal do kit montou/desmontou/reposicionou: notifica os ouvintes de oclusores. */
  dispararMudancaOclusor(): void {
    for (const cb of [...this.chamadosOclusores]) cb();
  }

  /** A mídia `(resolution: Xdppx)` mudou: notifica os ouvintes de DPR. */
  dispararMudancaDpr(): void {
    for (const cb of [...this.chamadosDpr]) cb();
  }

  get quadrosPendentes(): number {
    return this.quadros.size;
  }

  /** Alça do último quadro cancelado via `desfazerQuadro` (0 = nenhum). */
  get ultimoCancelado(): number {
    return this.quadroPorCancelar;
  }
}

describe('useViewportRect — observador do retângulo (ambiente simulado)', () => {
  it('emite o retângulo no primeiro quadro após montar', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    expect(d.emitidos).toEqual([]);
    d.avancarQuadro();
    expect(d.emitidos).toEqual([{ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: true, occluders: [] }]);
  });

  it('emite de novo ao redimensionar', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.redimensionar({ left: 8, top: 24, width: 800, height: 500 });
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 800, height: 500, scale: 1, visible: true, occluders: [] });
  });

  it('não emite repetido quando nada mudou', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.dispararRo();
    d.dispararEvento('resize');
    d.dispararEvento('scroll');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(1);
  });

  it('agrupa várias mudanças do mesmo quadro em um único envio', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.caixa = { left: 8, top: 90, width: 1024, height: 600 };
    d.dispararRo();
    d.dispararRo();
    d.dispararEvento('resize');
    d.dispararEvento('scroll');
    expect(d.emitidos.length).toBe(1); // nada saiu antes do quadro
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2); // um envio só, com o estado final
    expect(d.emitidos[1]).toEqual({ x: 8, y: 90, width: 1024, height: 600, scale: 1, visible: true, occluders: [] });
  });

  it('visible=false quando o tamanho é 0', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.redimensionar({ left: 8, top: 24, width: 0, height: 0 });
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 0, height: 0, scale: 1, visible: false, occluders: [] });
  });

  it('visible=false quando o documento fica oculto, e volta ao reaparecer', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.oculto = true;
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: false, occluders: [] });
    d.oculto = false;
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(3);
    expect(d.emitidos[2]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: true, occluders: [] });
  });

  it('visible=false quando o elemento some do documento', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.conectado = false;
    d.dispararRo();
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 0, y: 0, width: 0, height: 0, scale: 1, visible: false, occluders: [] });
  });

  it('scale acompanha o devicePixelRatio (por evento de DPR e por resize)', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.dpr = 2;
    d.dispararMudancaDpr();
    d.avancarQuadro();
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 2, visible: true, occluders: [] });
    d.dpr = 1.5;
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(3);
    expect(d.emitidos[2]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1.5, visible: true, occluders: [] });
  });

  it('parar() limpa observador, listeners e o quadro pendente (desmonte)', () => {
    const d = new DomSimulado();
    const observador = iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(1);

    d.dispararRo(); // agenda um quadro
    expect(d.quadrosPendentes).toBe(1);
    observador.parar();
    expect(d.desconexoesRo).toBe(1);
    expect(d.removidos).toEqual(['resize', 'scroll', 'dpr', 'doc:visibilitychange', 'oclusores']);
    expect(d.quadrosPendentes).toBe(0); // o pendente foi cancelado
    expect(d.ultimoCancelado).toBe(2); // a alça do quadro agendado após o primeiro envio
    // r12/FP-05: ao parar, o último retângulo visível sai uma vez com `visible:false` (antes de limpar).
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: false, occluders: [] });
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2); // nada saiu depois da despedida
    observador.parar(); // idempotente
    expect(d.desconexoesRo).toBe(1);
  });

  // r12/FP-05 — a despedida: `parar()` avisa o host que a área se foi (aposenta a superfície).
  it('ao parar emite visible=false uma vez', () => {
    const d = new DomSimulado();
    const observador = iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(1);
    observador.parar();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: false, occluders: [] });
  });

  it('parar duas vezes não emite de novo', () => {
    const d = new DomSimulado();
    const observador = iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    observador.parar();
    observador.parar();
    observador.parar();
    expect(d.emitidos.length).toBe(2); // só o retângulo de montaje e a despedida
  });

  it('parar antes do primeiro quadro não emite nada', () => {
    const d = new DomSimulado();
    const observador = iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    expect(d.quadrosPendentes).toBe(1);
    observador.parar();
    expect(d.emitidos).toEqual([]); // sem envio anterior, não há despedida
    d.avancarQuadro();
    expect(d.emitidos).toEqual([]); // e o quadro pendente morreu com o observador
  });

  it('parar com a última medição já invisível não duplica o visible=false', () => {
    const d = new DomSimulado();
    const observador = iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.oculto = true;
    d.dispararEventoDoc('visibilitychange');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2); // o visible=false do ocultamento já saiu pelo quadro
    observador.parar();
    expect(d.emitidos.length).toBe(2); // o host já sabe que a área está fora: nada a dizer
  });

  // r12/FP-09 — overlays do palco marcados com `data-sobre-render` são oclusores recortados à área.
  it('ambiente simulado devolve os oclusores dos seletores canônicos, recortados à área', () => {
    expect(SELETORES_OCLUENTES_PADRAO).toContain('[data-sobre-render]');
    const d = new DomSimulado();
    // Área do elemento: x 8..648, y 24..384. Caixas de `.rv-hud`, `.rv-hud-acoes`, dicas abertas e
    // um painel fora da área — todas marcadas com `data-sobre-render` no DOM de mentira.
    d.porSeletor = {
      '[data-sobre-render]': [
        { x: 0, y: 0, width: 160, height: 60 }, // .rv-hud no canto sup. esq. → corta em {8,24,152,36}
        { x: 620, y: 360, width: 60, height: 60 }, // .rv-hud-acoes no canto inf. dir. → {620,360,28,24}
        { x: 300, y: 200, width: 80, height: 40 }, // faixa de captura dentro da área → intacta
        { x: 700, y: 10, width: 50, height: 50 }, // nada por cima: descartado
      ],
    };
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambientePorSeletores());
    d.avancarQuadro();
    expect(d.emitidos[0]).toEqual({
      x: 8,
      y: 24,
      width: 640,
      height: 360,
      scale: 1,
      visible: true,
      occluders: [
        { x: 8, y: 24, width: 152, height: 36 },
        { x: 620, y: 360, width: 28, height: 24 },
        { x: 300, y: 200, width: 80, height: 40 },
      ],
    });
  });

  it('sem ResizeObserver no ambiente, ainda mede ao montar e no resize da janela', () => {
    const d = new DomSimulado();
    const semRo: AmbienteViewportRect = { ...d.ambiente(), observarTamanho: () => null };
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), semRo);
    d.avancarQuadro();
    expect(d.emitidos[0]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: true, occluders: [] });
    d.caixa = { left: 8, top: 24, width: 100, height: 100 };
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 100, height: 100, scale: 1, visible: true, occluders: [] });
  });

  // r05 — `visibilitychange` do documento (a aba minimizada/trocada não disparava nada antes).
  it('visible=false ao ocultar o documento (visibilitychange), e volta ao mostrar', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(1);
    d.oculto = true;
    d.dispararEventoDoc('visibilitychange');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2); // sem o listener do documento nada sairia aqui
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: false, occluders: [] });
    d.oculto = false;
    d.dispararEventoDoc('visibilitychange');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(3);
    expect(d.emitidos[2]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: true, occluders: [] });
  });

  it('visibilitychange sem mudança de estado não emite de novo', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.dispararEventoDoc('visibilitychange'); // segue visível
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(1);
  });

  // r05 — oclusores: menus/listas/diálogos por cima da área, recortados a ela.
  it('emite os oclusores recortados à área no primeiro quadro', () => {
    const d = new DomSimulado();
    // Área do elemento: x 8..648, y 24..384.
    d.oclusoresBrutos = [
      { x: 100, y: 10, width: 200, height: 60 }, // menu atravessando a borda de cima → 200×46
      { x: 600, y: 300, width: 100, height: 200 }, // lista no canto inferior direito → 48×84
      { x: 0, y: 500, width: 100, height: 100 }, // abaixo da área → descartado
    ];
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    expect(d.emitidos[0]).toEqual({
      x: 8,
      y: 24,
      width: 640,
      height: 360,
      scale: 1,
      visible: true,
      occluders: [
        { x: 100, y: 24, width: 200, height: 46 },
        { x: 600, y: 300, width: 48, height: 84 },
      ],
    });
  });

  it('oclusor abrindo, mudando ou fechando emite; parado, não emite (um envio por quadro)', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    expect(d.emitidos[0]?.occluders).toEqual([]);
    // Menu abre (portal montado): {0,100,40×50} ∩ área 8..648×24..384 → {8,100,32×50}.
    d.oclusoresBrutos = [{ x: 0, y: 100, width: 40, height: 50 }];
    d.dispararMudancaOclusor();
    d.dispararMudancaOclusor(); // duas mutações no mesmo quadro
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]?.occluders).toEqual([{ x: 8, y: 100, width: 32, height: 50 }]);
    // Notificação sem mudança real: nada sai.
    d.dispararMudancaOclusor();
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    // Menu fecha: volta a lista vazia.
    d.oclusoresBrutos = [];
    d.dispararMudancaOclusor();
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(3);
    expect(d.emitidos[2]?.occluders).toEqual([]);
  });

  it('documento oculto não reporta oclusores, e eles voltam ao mostrar', () => {
    const d = new DomSimulado();
    d.oclusoresBrutos = [{ x: 100, y: 100, width: 200, height: 200 }]; // dentro da área
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    expect(d.emitidos[0]?.occluders).toEqual([{ x: 100, y: 100, width: 200, height: 200 }]);
    d.oculto = true;
    d.dispararEventoDoc('visibilitychange');
    d.avancarQuadro();
    expect(d.emitidos[1]?.visible).toBe(false);
    expect(d.emitidos[1]?.occluders).toEqual([]);
    d.oculto = false;
    d.dispararEventoDoc('visibilitychange');
    d.avancarQuadro();
    expect(d.emitidos[2]?.occluders).toEqual([{ x: 100, y: 100, width: 200, height: 200 }]);
  });

  it('lerViewportRect monta o retângulo com os oclusores recortados', () => {
    const d = new DomSimulado();
    d.oclusoresBrutos = [
      { x: -50, y: -50, width: 100, height: 100 }, // canto superior esquerdo da janela → x 8..50, y 24..50
    ];
    expect(lerViewportRect(d.elemento, d.ambiente())).toEqual({
      x: 8,
      y: 24,
      width: 640,
      height: 360,
      scale: 1,
      visible: true,
      occluders: [{ x: 8, y: 24, width: 42, height: 26 }],
    });
    expect(lerViewportRect(null, d.ambiente()).occluders).toEqual([]); // elemento nulo → invisível, vazio
  });
});

describe('recortearArea — interseção oclusor × área', () => {
  const area = { x: 10, y: 20, width: 100, height: 50 }; // x 10..110, y 20..70

  it('oclusor totalmente dentro passa intacto', () => {
    expect(recortearArea(area, { x: 20, y: 30, width: 10, height: 10 })).toEqual({ x: 20, y: 30, width: 10, height: 10 });
  });

  it('oclusor cobrindo a área toda vira a área', () => {
    expect(recortearArea(area, { x: 0, y: 0, width: 500, height: 500 })).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  });

  it('oclusor parcialmente fora é cortado em cada borda', () => {
    expect(recortearArea(area, { x: 100, y: 60, width: 40, height: 40 })).toEqual({ x: 100, y: 60, width: 10, height: 10 });
    expect(recortearArea(area, { x: 0, y: 10, width: 20, height: 20 })).toEqual({ x: 10, y: 20, width: 10, height: 10 });
  });

  it('oclusor fora ou só encostando na borda não conta', () => {
    expect(recortearArea(area, { x: 110, y: 30, width: 20, height: 20 })).toBeNull(); // encosta à direita
    expect(recortearArea(area, { x: -30, y: 30, width: 40, height: 20 })).toBeNull(); // encosta à esquerda (x1 = 10)
    expect(recortearArea(area, { x: 30, y: 70, width: 20, height: 10 })).toBeNull(); // encosta embaixo
    expect(recortearArea(area, { x: 900, y: 900, width: 10, height: 10 })).toBeNull(); // longe
  });

  it('área degenerada (0×0) não aceita nada', () => {
    expect(recortearArea({ x: 0, y: 0, width: 0, height: 0 }, { x: 0, y: 0, width: 10, height: 10 })).toBeNull();
  });
});
