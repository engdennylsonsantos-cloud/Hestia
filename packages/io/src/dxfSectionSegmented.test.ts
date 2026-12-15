import { describe, expect, it } from 'vitest';
import { createEmptyProject, type SectionView } from '@hestia/model';
import { DXF_LAYER_CORTES } from './dxf.ts';
import { sectionMarksDxfOf } from './dxfSectionMarks.ts';

const view = (patch: Partial<SectionView> = {}): SectionView => ({
  id: 'v1',
  name: 'Corte A',
  kind: 'section',
  a: { x: 0, y: 0 },
  b: { x: 8, y: 3 },
  vertices: [{ x: 4, y: 0 }, { x: 4, y: 3 }],
  depth: 5,
  label: 'A',
  ...patch,
});

describe('DXF da marca de corte segmentada', () => {
  it('sai em CORTES com o traço segmentado, marcas nos vértices e cabeças só nas pontas', () => {
    const p = createEmptyProject();
    p.views = [view()];
    const marks = sectionMarksDxfOf(p, 100);
    expect(marks.lines.length).toBeGreaterThan(0);
    expect(marks.lines.every((l) => l.layer === DXF_LAYER_CORTES)).toBe(true);
    // Duas cabeças (4 textos: prancha e rótulo em cada ponta), mesmo com dois vértices.
    expect(marks.texts.map((t) => t.text)).toEqual(['-', 'A', '-', 'A']);
    expect(marks.texts.every((t) => Math.abs(t.height - 0.21) < 1e-9)).toBe(true);
    // Traço curto na diagonal em cada vértice (mudança de direção).
    for (const vtx of [{ x: 4, y: 0 }, { x: 4, y: 3 }]) {
      const tick = marks.lines.find((l) => {
        const cx = (l.a.x + l.b.x) / 2, cy = (l.a.y + l.b.y) / 2;
        return Math.abs(cx - vtx.x) < 1e-6 && Math.abs(cy - vtx.y) < 1e-6 && Math.abs(l.a.x - l.b.x) > 0.05 && Math.abs(l.a.y - l.b.y) > 0.05;
      });
      expect(tick).toBeDefined();
    }
  });

  it('a mesma vista sem vértices (projeto antigo) continua saindo como corte reto', () => {
    const p = createEmptyProject();
    p.views = [view({ vertices: undefined, b: { x: 8, y: 0 } })];
    const marks = sectionMarksDxfOf(p, 100);
    expect(marks.texts.map((t) => t.text)).toEqual(['-', 'A', '-', 'A']);
    // Não há marca diagonal de vértice.
    expect(marks.lines.some((l) => Math.abs(l.a.x - l.b.x) > 0.05 && Math.abs(l.a.y - l.b.y) > 0.05 && Math.abs(l.a.y) < 0.3 && Math.abs(l.b.y) < 0.3)).toBe(false);
  });
});
