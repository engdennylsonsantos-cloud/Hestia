import { describe, expect, it } from 'vitest';
import { createEmptyProject, makeBrise, type Project } from '@hestia/model';
import { buildBriseSolids } from './briseSolids.ts';

function projeto(): Project {
  const p = createEmptyProject('Teste');
  p.elements.b1 = {
    ...makeBrise({ id: 'b1', levelId: 'lv_0', typeId: 'brise_ripado_vertical', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, mark: 'BR-01' }),
    order: 1,
  };
  return p;
}

describe('sólidos 3D do brise', () => {
  it('extruda cada ripa e montante no lote do seu material, na categoria brise', () => {
    const lotes = buildBriseSolids(projeto(), 'lv_0');
    expect(lotes).toHaveLength(2);
    const madeira = lotes.find((l) => l.materialId === 'mat_madeira')!;
    const aco = lotes.find((l) => l.materialId === 'mat_aco')!;
    expect(madeira.category).toBe('brise');
    expect(aco.category).toBe('brise');
    expect(madeira.ids).toHaveLength(40);
    expect(aco.ids).toHaveLength(4);
    expect(madeira.ids.every((r) => r.id === 'b1' && r.count > 0)).toBe(true);
    expect(aco.ids.every((r) => r.id === 'b1' && r.count > 0)).toBe(true);
    expect(madeira.positions.length).toBeGreaterThan(0);
    expect(madeira.indices.length).toBeGreaterThan(0);
    expect(aco.positions.length).toBeGreaterThan(0);
    expect(aco.indices.length).toBeGreaterThan(0);
  });

  it('elemento oculto ou de outro nível não gera sólidos', () => {
    expect(buildBriseSolids(projeto(), 'lv_0', (id) => id === 'b1')).toEqual([]);
    expect(buildBriseSolids(projeto(), 'lv_1')).toEqual([]);
  });
});
