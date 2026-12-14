import { describe, expect, it } from 'vitest';
import { createEmptyProject, type SectionView } from '@hestia/model';
import { sectionMarksDxfOf } from './dxfSectionMarks.ts';

const view = (patch: Partial<SectionView> = {}): SectionView => ({ id: 'v1', name: 'Corte A', kind: 'section', a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, depth: 5, label: 'A', ...patch });

describe('DXF: marca de corte com a metade do símbolo anterior', () => {
  it('texto de 1,8 mm de papel (legível) e bolha de raio 1,75 mm de papel; a elevação segue em 2,5 mm', () => {
    const p = createEmptyProject();
    p.views = [view()];
    const marks = sectionMarksDxfOf(p, 100);
    for (const t of marks.texts) expect(t.height).toBeCloseTo(0.18, 9);
    // vértices da bolha (24 lados) ficam todos a 0,1885 m do centro da ponta a=(0,0)
    const naBolha = marks.lines.filter((l) => Math.abs(Math.hypot(l.a.x, l.a.y) - 0.175) < 1e-6);
    expect(naBolha.length).toBeGreaterThanOrEqual(24);
    p.views = [view({ kind: 'elevation' })];
    expect(sectionMarksDxfOf(p, 100).texts[0]!.height).toBeCloseTo(0.25, 9);
  });
});
