import { describe, expect, it } from 'vitest';
import { createEmptyProject, makePool, poolTypeOf, poolTypes, type Pool } from '@hestia/model';
import { alcasDePiscina, ladoEDeslocamento } from './poolHandles.ts';

const pool: Pool = { ...makePool({ id: 'a', levelId: 'lv_0', typeId: 'pool_alvenaria', params: { center: { x: 0, y: 0 }, width: 3.2, length: 10.5 }, internals: [{ id: 'b', kind: 'bench', side: 'left', width: 2, length: 0.4, depth: 0.3 }, { id: 's', kind: 'steps', side: 'near', width: 1.5, length: 0.3, steps: 3 }] }), order: 0 };
const proj = () => {
  const p = createEmptyProject('T');
  p.poolTypes = Object.fromEntries(poolTypes('pt').map((t) => [t.id, t]));
  p.elements.a = pool;
  return p;
};

describe('alças dos internos da piscina', () => {
  it('uma alça por interno, no centro da pegada', () => {
    const g = alcasDePiscina(proj(), ['a']);
    expect(g.map((x) => x.internalId)).toEqual(['b', 's']);
    expect(g[0]!.at.x).toBeCloseTo(-1.3 + 0.2, 6);
    expect(g[0]!.at.y).toBeCloseTo(0, 6);
    expect(g[1]!.at.y).toBeCloseTo(-4.95 + 0.45, 6);
  });
  it('sem seleção não há alça', () => {
    expect(alcasDePiscina(proj(), [])).toEqual([]);
  });
  it('arrastar escolhe o lado mais próximo e o deslocamento ao longo dele', () => {
    const p = proj();
    const t = poolTypeOf(p.poolTypes, 'pool_alvenaria');
    expect(ladoEDeslocamento(pool, t, { x: 1.4, y: 2 })).toEqual({ side: 'right', offset: 2 });
    const far = ladoEDeslocamento(pool, t, { x: -0.5, y: 4.9 })!;
    expect(far.side).toBe('far');
    expect(far.offset).toBeCloseTo(-0.5, 6);
  });
});
