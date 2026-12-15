import { useMemo } from 'react';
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
  // A seleção entra no contexto no mesmo commit do clique: a aba contextual, os botões e o painel de propriedades mudam juntos
  // (um desenho de prioridade baixa separado custava 2 a 3 commits extras por clique: troca de aba e nova medição da faixa).
  const selection = useUi((s) => s.selection);
  // Mesma identidade enquanto nada do que a faixa lê mudou: os painéis (`memo`) só redesenham quando o contexto muda de fato.
  const perimAtivo = perim.active;
  const perimModify = perim.modify;
  const perimSelecting = perim.selecting === true;
  return useMemo(
    () => ({ ...ui, selection, p, perimetro: perimAtivo ? { modify: perimModify, selecting: perimSelecting } : null }),
    [ui, selection, p, perimAtivo, perimModify, perimSelecting],
  );
}
