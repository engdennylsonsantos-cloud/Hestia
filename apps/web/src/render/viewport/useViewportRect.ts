/**
 * Retângulo da área de render na janela (r02 — frente do render nativo).
 *
 * Na 0.2.8 o renderizador desenha direto numa superfície nativa da janela; a web não recebe pixels,
 * só **reserva e informa o retângulo** dessa área. Este hook observa o elemento (ResizeObserver +
 * scroll/resize da janela + mudança de `devicePixelRatio`) e emite `{ x, y, width, height, scale,
 * visible }` em pixels CSS relativos à janela — no máximo um envio por quadro (`requestAnimationFrame`)
 * e só quando algo mudou de fato. `visible=false` quando o elemento some, tem tamanho 0 ou o
 * documento está oculto.
 *
 * O núcleo é `iniciarObservadorRetangulo`, desacoplado do React e do navegador pelo
 * `AmbienteViewportRect` injetável: os testes rodam em ambiente `node` (sem jsdom no repositório,
 * convenção de `RenderStage.test.ts`) com ResizeObserver e rAF simulados.
 */

import { useEffect, useRef, type RefObject } from 'react';

/** Retângulo da área de render, em pixels CSS relativos à janela (viewport). */
export interface ViewportRect {
  /** Borda esquerda do elemento na janela. */
  x: number;
  /** Borda superior do elemento na janela. */
  y: number;
  /** Largura CSS do elemento. */
  width: number;
  /** Altura CSS do elemento. */
  height: number;
  /** `devicePixelRatio` vigente: pixels físicos = CSS × scale. */
  scale: number;
  /** Falso quando o elemento some, tem tamanho 0 ou o documento está oculto. */
  visible: boolean;
}

/** Alça de um observador devolvida por `iniciarObservadorRetangulo`. */
export interface ObservadorRetangulo {
  /** Desconecta ResizeObserver, listeners da janela e o quadro pendente. Idempotente. */
  parar(): void;
}

/** Dependências de navegador do observador, injetáveis para teste. */
export interface AmbienteViewportRect {
  /** `devicePixelRatio` atual (fora do navegador: 1). */
  dpr(): number;
  /** O documento está oculto (`document.hidden`, aba minimizada). */
  oculto(): boolean;
  /** Agenda `cb` para o próximo quadro; devolve a alça de cancelamento. */
  quadro(cb: () => void): number;
  /** Cancela um quadro agendado por `quadro`. */
  desfazerQuadro(alca: number): void;
  /** Observa mudanças de tamanho do elemento; `null` quando o API não existe. */
  observarTamanho(elemento: Element, cb: () => void): { disconnect(): void } | null;
  /** Escuta um evento da janela; devolve a remoção. */
  ouvir(nome: string, cb: () => void, captura?: boolean): () => void;
  /** Escuta mudanças de `devicePixelRatio`; devolve a remoção. */
  ouvirMudancaDpr(cb: () => void): () => void;
}

/** Ambiente real (navegador). Tudo é protegido para SSR/node: o hook não pode explodir fora da janela. */
export const AMBIENTE_VIEWPORT_PADRAO: AmbienteViewportRect = {
  dpr: () => (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
  oculto: () => typeof document !== 'undefined' && document.hidden,
  quadro: (cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : (cb(), 0)),
  desfazerQuadro: (alca) => {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(alca);
  },
  observarTamanho: (elemento, cb) => {
    if (typeof ResizeObserver !== 'function') return null;
    const ro = new ResizeObserver(cb);
    ro.observe(elemento);
    return ro;
  },
  ouvir: (nome, cb, captura) => {
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(nome, cb, captura ?? false);
    return () => window.removeEventListener(nome, cb, captura ?? false);
  },
  ouvirMudancaDpr: (cb) => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
    let lista: MediaQueryList | null = null;
    // A mídia `(resolution: Xdppx)` vira falsa quando o DPR muda de qualquer lado do limiar; daí o re-vínculo.
    const aoMudar = () => {
      cb();
      vincular();
    };
    const vincular = () => {
      lista?.removeEventListener('change', aoMudar);
      lista = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      lista.addEventListener('change', aoMudar);
    };
    vincular();
    return () => {
      lista?.removeEventListener('change', aoMudar);
      lista = null;
    };
  },
};

/** Lê o retângulo atual do elemento no ambiente dado (elemento nulo/desconectado → invisível, tamanho 0). */
export function lerViewportRect(elemento: HTMLElement | null, ambiente: AmbienteViewportRect): ViewportRect {
  const caixa = elemento && elemento.isConnected ? elemento.getBoundingClientRect() : null;
  const width = caixa ? caixa.width : 0;
  const height = caixa ? caixa.height : 0;
  return {
    x: caixa ? caixa.left : 0,
    y: caixa ? caixa.top : 0,
    width,
    height,
    scale: ambiente.dpr(),
    visible: !!caixa && width > 0 && height > 0 && !ambiente.oculto(),
  };
}

/** Dois retângulos são o mesmo envio quando cada campo bate. */
function mesmoRect(a: ViewportRect, b: ViewportRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.scale === b.scale && a.visible === b.visible;
}

/**
 * Observa `elemento` e chama `aoMudar` com o retângulo — no máximo uma vez por quadro, só quando
 * mudou. O primeiro retângulo é emitido no primeiro quadro após a chamada ("emite ao montar").
 * `parar()` limpa tudo: desmonte do React ou troca de elemento.
 */
export function iniciarObservadorRetangulo(
  elemento: HTMLElement | null,
  aoMudar: (rect: ViewportRect) => void,
  ambiente: AmbienteViewportRect = AMBIENTE_VIEWPORT_PADRAO,
): ObservadorRetangulo {
  let ultimo: ViewportRect | null = null;
  let alca: number | null = null;
  let parado = false;
  const limpezas: (() => void)[] = [];

  // Vários eventos (resize, scroll, RO, DPR) podem cair antes do próximo quadro; a alça pendente os
  // dobra em uma única medição — feita nesse quadro, sobre o estado atual — e o `mesmoRect` abaixo só
  // deixa passar o que mudou de fato desde o último envio.
  const pedirMedicao = (): void => {
    if (parado || alca !== null) return;
    alca = ambiente.quadro(() => {
      alca = null;
      if (parado) return;
      const proximo = lerViewportRect(elemento, ambiente);
      if (ultimo && mesmoRect(ultimo, proximo)) return;
      ultimo = proximo;
      aoMudar(proximo);
    });
  };

  if (elemento) {
    const ro = ambiente.observarTamanho(elemento, pedirMedicao);
    if (ro) limpezas.push(() => ro.disconnect());
  }
  limpezas.push(
    ambiente.ouvir('resize', pedirMedicao),
    // Captura: o retângulo muda também quando um contêiner com rolagem dentro da janela rola.
    ambiente.ouvir('scroll', pedirMedicao, true),
    ambiente.ouvirMudancaDpr(pedirMedicao),
  );
  pedirMedicao();

  return {
    parar() {
      if (parado) return;
      parado = true;
      if (alca !== null) {
        ambiente.desfazerQuadro(alca);
        alca = null;
      }
      for (const limpar of limpezas) limpar();
      limpezas.length = 0;
    },
  };
}

/**
 * Hook: observa o elemento de `ref` e entrega o retângulo por `aoMudarRetangulo`. O callback fica
 * num ref — trocar a função (re-render) não recria os observadores; o efeito só depende da `ref`.
 */
export function useViewportRect(ref: RefObject<HTMLElement | null>, aoMudarRetangulo: (rect: ViewportRect) => void): void {
  const callbackRef = useRef(aoMudarRetangulo);
  callbackRef.current = aoMudarRetangulo;
  useEffect(() => {
    const observador = iniciarObservadorRetangulo(ref.current, (rect) => callbackRef.current(rect));
    return () => observador.parar();
  }, [ref]);
}
