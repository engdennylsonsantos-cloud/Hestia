import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@hestia/model';
import { createEmptyProject, type DetailRegion } from '@hestia/model';
import { regionsDxfOf } from './dxfNotes.ts';

const P = (x: number, y: number): Vec2 => ({ x, y });
const RECT: Vec2[] = [P(0, 0), P(6, 0), P(6, 4), P(0, 4)];
const L: Vec2[] = [P(0, 0), P(6, 0), P(6, 2), P(3, 2), P(3, 5), P(0, 5)];

/** Aresta inclinada (dx e dy não nulos) de um anel. */
function diagonais(ring: readonly Vec2[]): Array<[Vec2, Vec2]> {
  const out: Array<[Vec2, Vec2]> = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (Math.abs(b.x - a.x) > 1e-9 && Math.abs(b.y - a.y) > 1e-9) out.push([a, b]);
  }
  return out;
}

describe('região preenchida no DXF sem aresta interna da triangulação', () => {
  for (const [nome, boundary] of [['retângulo', RECT], ['polígono em L', L]] as const) {
    it(`${nome}: lados do HATCH e contornos são só os anéis da região`, () => {
      const p = createEmptyProject();
      for (const typeId of ['frt_grama', 'frt_concreto']) {
        const region: DetailRegion = { id: `dr_${typeId}`, typeId, boundary };
        const out = regionsDxfOf(p, [region], 100);
        for (const ring of out.regions ?? []) expect(diagonais(ring)).toEqual([]);
        for (const h of out.hatches ?? []) {
          expect(h.loops).toHaveLength(1);
          expect(h.loops[0]).toEqual(boundary);
          for (const loop of h.loops) expect(diagonais(loop)).toEqual([]);
        }
      }
    });
  }
});
