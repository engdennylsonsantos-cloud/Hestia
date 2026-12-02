import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fitMask } from './fitCount.ts';
import { ehItemDeLista } from '../../editor/seletorNativo.ts';

/**
 * Item recolhível de uma linha (painel da faixa ou aba). `node` aparece na linha; `menu`, se houver, é como ele aparece
 * no popup de "mais" (padrão: o próprio `node`).
 */
export interface FitItem {
  key: string;
  /** Chave de cache da medição quando a largura de um mesmo `key` muda (ex.: aba em negrito quando ativa). */
  measureKey?: string;
  node: ReactElement;
  menu?: ReactElement;
  /** Item ativo (aba selecionada): se ele for recolhido, o botão "mais" fica marcado. */
  active?: boolean;
  /** Quanto maior, mais tarde o item é recolhido (padrão 0; empate recolhe o mais à direita primeiro). */
  priority?: number;
}

interface FitRowProps {
  items: FitItem[];
  className: string;
  role?: string;
  ariaLabel: string;
  /** Escopo da medição (ex.: idioma); quando muda, limpa larguras em cache. */
  measureScope?: string;
  /** Rótulo e conteúdo do botão que abre os itens que não cabem. */
  moreLabel: string;
  moreContent: ReactNode;
  /** Classe extra do popup ("panels" ou "tabs"). */
  popClass: string;
}

const MORE_FALLBACK = 30;

const cacheKeyOf = (it: FitItem): string => it.measureKey ?? it.key;

/**
 * Linha que recolhe pelo fim sem duplicar nós na árvore React/DOM: cada item é montado uma única vez e sua largura
 * natural (já somada ao gap da linha) é guardada em cache por chave (`measureKey ?? key`). Reaproveita as larguras
 * em trocas de aba posteriores, recalculando apenas com `fitMask` puro quando muda a seleção ou a largura da caixa.
 */
export const FitRow = memo(function FitRow({
  items,
  className,
  role,
  ariaLabel,
  measureScope,
  moreLabel,
  moreContent,
  popClass,
}: FitRowProps): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const moreW = useRef(MORE_FALLBACK);
  const metrics = useRef<{ gap: number; pad: number; ready: boolean }>({ gap: 0, pad: 0, ready: false });
  const widthCache = useRef<Map<string, number>>(new Map());
  const scopeRef = useRef(measureScope);
  if (scopeRef.current !== measureScope) {
    scopeRef.current = measureScope;
    widthCache.current.clear();
  }

  const [boxWidth, setBoxWidth] = useState(0);
  const [, bumpMeasure] = useState(0);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  // Largura útil observada via ResizeObserver (evita getComputedStyle/getBoundingClientRect em cada clique de aba).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const cs = getComputedStyle(el);
    metrics.current = {
      gap: parseFloat(cs.columnGap) || 0,
      pad: (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0),
      ready: true,
    };
    const updateWidth = (w: number): void => {
      setBoxWidth((old) => (old === w ? old : w));
    };
    updateWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      updateWidth(typeof w === 'number' && w > 0 ? Math.round(w) : el.clientWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [className]);

  // Mede somente os itens que ainda não possuem largura em cache e atualiza o botão "mais".
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!metrics.current.ready) {
      const cs = getComputedStyle(el);
      metrics.current = {
        gap: parseFloat(cs.columnGap) || 0,
        pad: (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0),
        ready: true,
      };
    }
    if (more.current) {
      const mw = more.current.getBoundingClientRect().width;
      if (mw > 0) moreW.current = mw;
    }
    const { gap } = metrics.current;
    let changed = false;
    for (const child of el.children) {
      const key = child.getAttribute('data-fit-key');
      if (!key || widthCache.current.has(key)) continue;
      widthCache.current.set(key, child.getBoundingClientRect().width + gap);
      changed = true;
    }
    const curW = el.clientWidth;
    if (curW > 0 && boxWidth === 0) {
      setBoxWidth(curW);
    } else if (changed) {
      bumpMeasure((n) => n + 1);
    }
  }, [items, measureScope, boxWidth]);

  // Popup posicionado sob o botão "mais", alinhado à direita e dentro da tela.
  useLayoutEffect(() => {
    if (!open || !pop.current || !more.current) return;
    const a = more.current.getBoundingClientRect();
    const w = pop.current.offsetWidth;
    const h = pop.current.offsetHeight;
    setPos({ left: Math.max(4, Math.min(a.right - w, window.innerWidth - w - 4)), top: Math.min(a.bottom + 1, window.innerHeight - h - 4) });
  }, [open]);

  // Ao abrir, o foco vai para o primeiro botão do popup (teclado).
  useEffect(() => {
    if (open) pop.current?.querySelector<HTMLElement>('button:not(:disabled), select:not(:disabled)')?.focus();
  }, [open]);

  // Fecha com Escape (devolve o foco ao botão "mais") ou com um clique fora do popup e do botão.
  useEffect(() => {
    if (!open) return undefined;
    const down = (e: PointerEvent): void => {
      const t = e.target as Element;
      if (ehItemDeLista(t) || pop.current?.contains(t) || more.current?.contains(t) || t.closest?.('.rb-menu')) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      more.current?.focus();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);

  const allCached = items.every((it) => widthCache.current.has(cacheKeyOf(it)));
  const mask = allCached
    ? fitMask(
        items.map((it) => widthCache.current.get(cacheKeyOf(it)) ?? 0),
        items.map((it) => it.priority ?? 0),
        Math.max(0, boxWidth - metrics.current.pad),
        moreW.current + metrics.current.gap,
      )
    : items.map(() => true);

  const shown = items.filter((_, i) => mask[i]);
  const hidden = items.filter((_, i) => !mask[i]);
  const showPop = open && hidden.length > 0;

  return (
    <>
      <div className={className} ref={box} role={role} aria-label={ariaLabel}>
        {shown.map((it) => (
          <div key={it.key} data-fit-key={cacheKeyOf(it)} className="fit-cell">
            {it.node}
          </div>
        ))}
        {hidden.length > 0 && (
          <button
            ref={more}
            className={`fit-more${open ? ' on' : ''}${hidden.some((it) => it.active) ? ' has-active' : ''}`}
            aria-label={moreLabel}
            title={moreLabel}
            aria-haspopup="true"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {moreContent}
          </button>
        )}
      </div>
      {showPop && createPortal(
        <div
          ref={pop}
          className={`fit-pop ${popClass}`}
          role="dialog"
          aria-label={moreLabel}
          style={{ left: pos.left, top: pos.top }}
          onClick={(e) => {
            // Escolher um item fecha o popup; o botão que abre outro menu (▾) continua aberto. Na fase de borbulhamento
            // (não na de captura): fechar antes desmontava o botão e a ação do item não rodava.
            const b = (e.target as Element).closest('button');
            if (b && !b.hasAttribute('aria-haspopup') && !b.disabled) setOpen(false);
          }}
        >
          {hidden.map((it) => <Fragment key={it.key}>{it.menu ?? it.node}</Fragment>)}
        </div>,
        document.body,
      )}
    </>
  );
});
