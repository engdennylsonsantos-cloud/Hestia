import { describe, expect, it } from 'vitest';
import { resolveLevel } from '@hestia/engine';
import { createEmptyProject } from '@hestia/model';
import type { PlanInput } from './build.ts';
import { buildPlanLiveOverlay } from './planOverlay.ts';
import { LIGHT } from './types.ts';

/*
 * Vistoria elétrica 11/12 (A7): o balão do snap e o rótulo da porta/cota caíam no mesmo ponto e se sobrepunham. O rótulo da
 * prévia desce quando divide a âncora com o balão do snap; o balão continua logo acima do cursor.
 */

function entrada(over: Partial<PlanInput> = {}): PlanInput {
  const p = createEmptyProject('t');
  return {
    project: p, levelId: 'lv_0', resolved: resolveLevel(p, 'lv_0', new Map()), below: null,
    viewport: { cx: 1, cy: 1, zoom: 100, width: 800, height: 600 },
    theme: LIGHT, dark: false, selection: [], hover: null, preview: [], inference: null, showGrid: false, ...over,
  };
}

describe('etiquetas do snap não se sobrepõem (A7)', () => {
  it('rótulo da prévia no mesmo ponto do snap desce; o balão do snap fica acima do ponto', () => {
    const at = { x: 1, y: 2 };
    const o = buildPlanLiveOverlay(entrada({
      inference: { point: at, kind: 'endpoint', guides: [] },
      preview: [{ kind: 'label', at, text: 'Porta: entrada' }],
    }));
    const snap = o.labels.find((l) => l.text === 'Extremidade')!;
    const porta = o.labels.find((l) => l.text === 'Porta: entrada')!;
    expect(snap.dy).toBe(-12);
    expect(porta.dy).toBe(16);
    expect(porta.dy! - snap.dy!).toBeGreaterThanOrEqual(24);
  });

  it('rótulo da prévia longe do snap mantém o deslocamento de sempre', () => {
    const o = buildPlanLiveOverlay(entrada({
      inference: { point: { x: 1, y: 2 }, kind: 'endpoint', guides: [] },
      preview: [{ kind: 'label', at: { x: 4, y: 5 }, text: 'Cota 2,95 m' }],
    }));
    expect(o.labels.find((l) => l.text === 'Cota 2,95 m')!.dy).toBe(-14);
  });
});
