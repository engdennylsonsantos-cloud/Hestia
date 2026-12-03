/**
 * Retângulo da área de render na janela (r02 — frente do render nativo).
 *
 * Na 0.2.8 o renderizador desenha direto numa superfície nativa da janela; a web não recebe pixels,
 * só **reserva e informa o retângulo** dessa área. Este hook observa o elemento (ResizeObserver +
 * scroll/resize da janela + mudança de `devicePixelRatio`) e emite `{ x, y, width, height, scale,
 * visible }` em pixels CSS relativos à janela — no máximo um envio por quadro (`requestAnimationFrame`)
 * e só quando algo mudou de fato. `visible=false` quando o elemento some, tem tamanho 0 ou o
 * documento está oculto (o hook escuta `visibilitychange` do documento). Cada campo vai ao
 * renderizador; `occluders` são os retângulos (recortados à área) dos elementos HTML POR CIMA dela
 * (menus, listas suspensas, diálogos), coletados pelo `data-sobre-render` e pelos portais comuns do
 * kit — é o que o compositor nativo usa para não desenhar sob a interface. Ao parar (desmonte, troca
 * de elemento), o observador emite mais um retângulo com `visible:false` quando houve envio anterior
 * visível: é como o host aposenta a superfície reservada (r12/FP-05).
 *
 * O núcleo é `iniciarObservadorRetangulo`, desacoplado do React e do navegador pelo
 * `AmbienteViewportRect` injetável: os testes rodam em ambiente `node` (sem jsdom no repositório,
 * convenção de `RenderStage.test.ts`) com ResizeObserver e rAF simulados.
 */

import { useEffect, useRef, type RefObject } from 'react';

/** Retângulo em pixels CSS relativos à janela (sem `scale`/`visible`): um oclusor sobre a área. */
export interface RectOcluder {
  x: number;
  y: number;
  width: number;
  height: number;
}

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
  /**
   * Retângulos POR CIMA da área (menus abertos, listas suspensas, diálogos, painéis flutuantes),
   * já recortados à área. Vazio quando nada cobre o render.
   */
  occluders: RectOcluder[];
}

/**
 * Área retangular usada para recorte de oclusores (mesma origem do `ViewportRect`: CSS relativo à
 * janela). Sem `scale`/`visible`/`occluders` — só a geometria.
 */
export interface AreaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Interseção de um retângulo com a área, recortada; `null` quando não se sobrepõem. */
export function recortearArea(area: AreaRect, r: RectOcluder): RectOcluder | null {
  if (!(area.width > 0) || !(area.height > 0)) return null;
  const x0 = Math.max(area.x, r.x);
  const y0 = Math.max(area.y, r.y);
  const x1 = Math.min(area.x + area.width, r.x + r.width);
  const y1 = Math.min(area.y + area.height, r.y + r.height);
  const width = x1 - x0;
  const height = y1 - y0;
  if (!(width > 0) || !(height > 0)) return null;
  return { x: x0, y: y0, width, height };
}

/** Alça de um observador devolvida por `iniciarObservadorRetangulo`. */
export interface ObservadorRetangulo {
  /**
   * Desconecta ResizeObserver, listeners da janela e o quadro pendente. Idempotente. Se houve envio
   * visível, emite antes de limpar `{...ultimo, visible:false}` — uma única vez (r12/FP-05).
   */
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
  /** Escuta um evento do documento (ex.: `visibilitychange`); devolve a remoção. */
  ouvirDocumento(nome: string, cb: () => void): () => void;
  /** Escuta mudanças de `devicePixelRatio`; devolve a remoção. */
  ouvirMudancaDpr(cb: () => void): () => void;
  /**
   * Retângulos brutos (CSS relativos à janela, ainda não recortados) dos elementos que ficam POR
   * CIMA da área de render: os marcados com `data-sobre-render` e os portais comuns do kit. Fora do
   * navegador devolve lista vazia.
   */
  oclusores(): RectOcluder[];
  /** Observa montar/desmontar/reposicionar oclusores (menu abrindo, diálogo movendo); devolve a remoção. */
  observarOclusores(cb: () => void): () => void;
}

/**
 * Seletores padrão dos elementos flutuantes do kit que cobrem a área (investigados em
 * `apps/web/src/ui/kit`): `ListaSuspensa` monta um portal `.kit-lsusp-lista` em `document.body` e a
 * `Janela` renderiza um overlay de diálogo `.kit-ov` (ambos `position: fixed`). Não há uma classe
 * única para todas as superfícies do kit, então o marcador explícito `data-sobre-render` é o
 * contrato primário e estas duas raízes são o padrão reconhecido.
 */
export const SELETORES_OCLUENTES_PADRAO: readonly string[] = [
  '[data-sobre-render]',
  '.kit-lsusp-lista',
  '.kit-ov',
];

/** Lista de oclusão padrão (navegador): caixas atuais dos elementos dos seletores acima. */
function oclusoresPadrao(): RectOcluder[] {
  if (typeof document === 'undefined') return [];
  const out: RectOcluder[] = [];
  for (const sel of SELETORES_OCLUENTES_PADRAO) {
    let nodes: NodeListOf<Element>;
    try {
      nodes = document.querySelectorAll(sel);
    } catch {
      continue;
    }
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i] as HTMLElement;
      if (!el.isConnected) continue;
      const c = el.getBoundingClientRect();
      if (c.width > 0 && c.height > 0) out.push({ x: c.left, y: c.top, width: c.width, height: c.height });
    }
  }
  return out;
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
  ouvirDocumento: (nome, cb) => {
    if (typeof document === 'undefined') return () => {};
    document.addEventListener(nome, cb);
    return () => document.removeEventListener(nome, cb);
  },
  oclusores: oclusoresPadrao,
  observarOclusores: (cb) => {
    if (typeof document === 'undefined' || typeof MutationObserver !== 'function' || !document.body) {
      return () => {};
    }
    // Só montar/desmontar (portais abrindo/fechando) e reposicionar (menu/fixa mudando style/class);
    // `pedirMedicao` dobra tudo em uma medição por quadro e o `mesmoRect` só deixa sair o que mudou.
    const mo = new MutationObserver(cb);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    return () => mo.disconnect();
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
  const x = caixa ? caixa.left : 0;
  const y = caixa ? caixa.top : 0;
  const visible = !!caixa && width > 0 && height > 0 && !ambiente.oculto();
  // Oclusores só interessam quando há área visível a cobrir; invisível → nada por cima a reportar.
  const brutos = visible ? ambiente.oclusores() : [];
  const area: AreaRect = { x, y, width, height };
  const occluders: RectOcluder[] = [];
  for (const r of brutos) {
    const recorte = recortearArea(area, r);
    if (recorte) occluders.push(recorte);
  }
  return { x, y, width, height, scale: ambiente.dpr(), visible, occluders };
}

/** Dois conjuntos de oclusores são iguais quando têm as mesmas caixas, na mesma ordem (document order). */
function mesmosOclusores(a: readonly RectOcluder[], b: readonly RectOcluder[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) return false;
    if (x.x !== y.x || x.y !== y.y || x.width !== y.width || x.height !== y.height) return false;
  }
  return true;
}

/** Dois retângulos são o mesmo envio quando cada campo bate (inclusive a lista de oclusores). */
function mesmoRect(a: ViewportRect, b: ViewportRect): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.scale === b.scale &&
    a.visible === b.visible &&
    mesmosOclusores(a.occluders, b.occluders)
  );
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
    // r05: ocultar a aba (minimizar/trocar) troca `visible` — `visibilitychange` é do documento.
    ambiente.ouvirDocumento('visibilitychange', pedirMedicao),
    // r05: menu/lista/diálogo abrindo, fechando ou reposicionando muda a lista de oclusores.
    ambiente.observarOclusores(pedirMedicao),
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
      // r12/FP-05: parar (desmonte/troca de elemento) faz a área sumir — se o último retângulo
      // enviado estava visível, sai mais um com `visible:false` para o host aposentar a superfície.
      // Já invisível não há nada novo a dizer; o `parado` acima garante "uma única vez".
      if (ultimo && ultimo.visible) aoMudar({ ...ultimo, visible: false });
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
