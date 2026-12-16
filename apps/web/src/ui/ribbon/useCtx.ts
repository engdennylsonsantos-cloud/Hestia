import { useDeferredValue, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useProject } from '../../editor/controller.ts';
import { usePerimeter } from '../../editor/perimeter.ts';
import { useUi } from '../../editor/state.ts';
import type { RibbonCtx } from './actions.ts';

/** Estado que a faixa (e a barra de acesso rápido) lê; o seletor raso evita redesenhar a cada movimento do cursor. */
export function useRibbonCtx(): RibbonCtx {
  const p = useProject();
  const perim = usePerimeter();
  const ui = useUi(useShallow((s) => ({
    tool: s.tool, view: s.view, planKind: s.planKind, areaPlanId: s.areaPlanId, planViewId: s.planViewId, levelId: s.levelId,
    showGrid: s.showGrid, showUnderlay: s.showUnderlay,
    showRoofProjection: s.showRoofProjection, mapaCorteAterro: s.mapaCorteAterro, propsOpen: s.propsOpen, browserOpen: s.browserOpen, sides: s.dock.sides, options: s.options,
    facePaintActive: s.facePaint.active,
    facePaintMode: s.facePaint.mode,
  })));
  // A faixa (aba contextual, botões) lê a seleção num desenho de prioridade baixa: o clique/caixa e o realce no desenho não esperam
  // os ~70 botões. A seleção fica fora do seletor raso para o contexto mudar de identidade uma vez só, já com a seleção nova.
  const selection = useDeferredValue(useUi((s) => s.selection));
  // Mesma identidade enquanto nada do que a faixa lê mudou: os painéis (`memo`) só redesenham quando o contexto muda de fato.
  const perimAtivo = perim.active;
  const perimModify = perim.modify;
  const perimSelecting = perim.selecting === true;
  return useMemo(
    () => ({ ...ui, selection, p, perimetro: perimAtivo ? { modify: perimModify, selecting: perimSelecting } : null }),
    [ui, selection, p, perimAtivo, perimModify, perimSelecting],
  );
}
