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
import { iniciarObservadorRetangulo, type AmbienteViewportRect, type ViewportRect } from './useViewportRect.ts';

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
  readonly emitidos: ViewportRect[] = [];
  desconexoesRo = 0;
  removidos: string[] = [];
  /** Elemento falso: só o que o núcleo lê. */
  readonly elemento: HTMLElement;
  private alcaSeq = 0;
  private quadroPorCancelar = 0;
  private readonly quadros = new Map<number, () => void>();
  private readonly ouvintes = new Map<string, (() => void)[]>();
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
      ouvirMudancaDpr: (cb) => {
        this.chamadosDpr.push(cb);
        return () => {
          this.removidos.push('dpr');
          this.chamadosDpr.length = 0;
        };
      },
    };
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
    expect(d.emitidos).toEqual([{ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: true }]);
  });

  it('emite de novo ao redimensionar', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.redimensionar({ left: 8, top: 24, width: 800, height: 500 });
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 800, height: 500, scale: 1, visible: true });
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
    expect(d.emitidos[1]).toEqual({ x: 8, y: 90, width: 1024, height: 600, scale: 1, visible: true });
  });

  it('visible=false quando o tamanho é 0', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.redimensionar({ left: 8, top: 24, width: 0, height: 0 });
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 0, height: 0, scale: 1, visible: false });
  });

  it('visible=false quando o documento fica oculto, e volta ao reaparecer', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.oculto = true;
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: false });
    d.oculto = false;
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(3);
    expect(d.emitidos[2]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: true });
  });

  it('visible=false quando o elemento some do documento', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.conectado = false;
    d.dispararRo();
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 0, y: 0, width: 0, height: 0, scale: 1, visible: false });
  });

  it('scale acompanha o devicePixelRatio (por evento de DPR e por resize)', () => {
    const d = new DomSimulado();
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), d.ambiente());
    d.avancarQuadro();
    d.dpr = 2;
    d.dispararMudancaDpr();
    d.avancarQuadro();
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 2, visible: true });
    d.dpr = 1.5;
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(3);
    expect(d.emitidos[2]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1.5, visible: true });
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
    expect(d.removidos).toEqual(['resize', 'scroll', 'dpr']);
    expect(d.quadrosPendentes).toBe(0); // o pendente foi cancelado
    expect(d.ultimoCancelado).toBe(2); // a alça do quadro agendado após o primeiro envio
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(1); // nada saiu depois do desmonte
    observador.parar(); // idempotente
    expect(d.desconexoesRo).toBe(1);
  });

  it('sem ResizeObserver no ambiente, ainda mede ao montar e no resize da janela', () => {
    const d = new DomSimulado();
    const semRo: AmbienteViewportRect = { ...d.ambiente(), observarTamanho: () => null };
    iniciarObservadorRetangulo(d.elemento, (r) => d.emitidos.push(r), semRo);
    d.avancarQuadro();
    expect(d.emitidos[0]).toEqual({ x: 8, y: 24, width: 640, height: 360, scale: 1, visible: true });
    d.caixa = { left: 8, top: 24, width: 100, height: 100 };
    d.dispararEvento('resize');
    d.avancarQuadro();
    expect(d.emitidos.length).toBe(2);
    expect(d.emitidos[1]).toEqual({ x: 8, y: 24, width: 100, height: 100, scale: 1, visible: true });
  });
});
