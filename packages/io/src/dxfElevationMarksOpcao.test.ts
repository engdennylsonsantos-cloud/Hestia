import { describe, expect, it } from 'vitest';
import { createEmptyProject, type SectionView } from '@hestia/model';
import { sectionMarksDxfOf } from './dxfSectionMarks.ts';

const elevacao = (id: string, a: { x: number; y: number }, b: { x: number; y: number }): SectionView => ({
  id,
  name: id,
  kind: 'elevation',
  a,
  b,
  depth: 5,
});

const maiorLinha = (marks: ReturnType<typeof sectionMarksDxfOf>): number => {
  let max = 0;
  for (const l of marks.lines) max = Math.max(max, Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y));
  return max;
};

describe('DXF: marcas de elevação sem a linha na implantação (D-10)', () => {
  it('com elevationLines: false só saem as bolhas/pinos, sem os traços de 10 m do retângulo', () => {
    const p = createEmptyProject();
    p.views = [elevacao('n', { x: 0, y: 10 }, { x: 10, y: 10 }), elevacao('s', { x: 0, y: 0 }, { x: 10, y: 0 })];
    const cheio = sectionMarksDxfOf(p, 100);
    const marcas = sectionMarksDxfOf(p, 100, { elevationLines: false });
    expect(maiorLinha(cheio)).toBeGreaterThan(8);
    expect(maiorLinha(marcas)).toBeLessThan(1.2);
    expect(marcas.texts.length).toBe(cheio.texts.length);
    expect(marcas.texts.length).toBeGreaterThan(0);
  });
});
