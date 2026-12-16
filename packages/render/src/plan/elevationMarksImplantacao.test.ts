import { describe, expect, it } from 'vitest';
import { createEmptyProject, makePlanView, ProjectStore, type Project, type SectionView } from '@hestia/model';
import { resolveLevel } from '@hestia/engine';
import { buildPlanGeometry, type PlanInput } from './build.ts';
import { sectionMarksOf } from './sectionMarks.ts';
import { LIGHT } from './types.ts';
import type { PlanPaint } from './style.ts';

const paint = { visible: true, color: '#123456', cutPx: 1, projPx: 1 } as PlanPaint;

function projetoComElevacoes(): Project {
  const p = createEmptyProject('Implantação');
  p.views = [
    { id: 'e1', name: 'Norte', kind: 'elevation', a: { x: 0, y: 10 }, b: { x: 10, y: 10 }, depth: 5, role: 'north' },
    { id: 'e2', name: 'Sul', kind: 'elevation', a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, depth: 5, role: 'south' },
    { id: 'e3', name: 'Leste', kind: 'elevation', a: { x: 10, y: 0 }, b: { x: 10, y: 10 }, depth: 5, role: 'east' },
    { id: 'e4', name: 'Oeste', kind: 'elevation', a: { x: 0, y: 0 }, b: { x: 0, y: 10 }, depth: 5, role: 'west' },
  ] satisfies SectionView[];
  return p;
}

const maiorSegmento = (strokes: ReturnType<typeof sectionMarksOf>['strokes']): number => {
  let max = 0;
  for (const s of strokes) {
    if (s.closed) continue;
    for (let i = 1; i < s.pts.length; i++) {
      const a = s.pts[i - 1]!, b = s.pts[i]!;
      max = Math.max(max, Math.hypot(b.x - a.x, b.y - a.y));
    }
  }
  return max;
};

describe('marcas de elevação na implantação/locação (D-10)', () => {
  it('sem a linha de elevação ficam só as marcas/pinos (não sobra o retângulo de 10 m sobre o lote)', () => {
    const p = projetoComElevacoes();
    const cheio = sectionMarksOf(p, LIGHT, paint, 100);
    const soMarcas = sectionMarksOf(p, LIGHT, paint, 100, [], { elevationLines: false });
    expect(maiorSegmento(cheio.strokes)).toBeGreaterThan(8);
    expect(maiorSegmento(soMarcas.strokes)).toBeLessThan(1.2);
    // As bolhas e os rótulos das quatro elevações continuam.
    expect(soMarcas.labels.length).toBe(cheio.labels.length);
    expect(soMarcas.fills.length).toBe(cheio.fills.length);
  });

  it('a opção da vista de planta (`elevationLines: false`) vale no desenho e não afeta a planta padrão', () => {
    const s = new ProjectStore(projetoComElevacoes());
    s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_impl', levelId: 'lv_0', name: 'Implantação e locação' }) });
    s.exec({ type: 'setPlanGraphics', planId: 'pv_impl', patch: { elevationLines: false } });
    const p = s.project;
    const entrada = (planId?: string): PlanInput => ({
      project: p,
      levelId: 'lv_0',
      resolved: resolveLevel(p, 'lv_0'),
      below: null,
      viewport: { cx: 5, cy: 5, zoom: 20, width: 800, height: 600 },
      theme: LIGHT,
      dark: false,
      selection: [],
      hover: null,
      preview: [],
      inference: null,
      showGrid: false,
      ...(planId ? { planId } : {}),
    });
    const longos = (ops: ReturnType<typeof buildPlanGeometry>): number =>
      ops.strokes.filter((st) => st.pts.length === 2 && Math.hypot(st.pts[1]!.x - st.pts[0]!.x, st.pts[1]!.y - st.pts[0]!.y) > 8).length;
    expect(longos(buildPlanGeometry(entrada()))).toBeGreaterThan(0);
    expect(longos(buildPlanGeometry(entrada('pv_impl')))).toBe(0);
  });
});
