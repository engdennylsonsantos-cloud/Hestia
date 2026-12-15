import { describe, expect, it } from 'vitest';
import { boxOf, multiPoints } from '@hestia/geom';
import { ProjectStore, createEmptyProject, makeWall, type Id } from '@hestia/model';
import { computeSection } from './index.ts';

const v = (x: number, y: number) => ({ x, y });

function addWall(store: ProjectStore, id: Id, a: { x: number; y: number }, b: { x: number; y: number }) {
  store.exec({ type: 'addWall', wall: makeWall({ id, typeId: 'wt_alv14', levelId: 'lv_0', a, b, height: 3 }) });
}

describe('corte segmentado: geometria e trechos', () => {
  it('dois trechos ortogonais: cada trecho corta no seu plano e o eixo soma os comprimentos', () => {
    const store = new ProjectStore(createEmptyProject());
    // Trecho 1 (horizontal, y=0, x=0..4) corta a parede wA (vertical em x=2) em t=2.
    addWall(store, 'wA', v(2, -1), v(2, 3));
    // Trecho 2 (vertical, x=4, y=0..6) corta a parede wB (horizontal em y=4) em t local 4 → global 8.
    addWall(store, 'wB', v(2, 4), v(8, 4));
    const r = computeSection(store.project, { a: v(0, 0), b: v(4, 6), vertices: [v(4, 0)], depth: 3 });
    expect(r.length).toBeCloseTo(10, 9);
    const cutBoxOf = (id: Id) => {
      const polys = r.cut.flatMap((c) => (c.parts ?? []).filter((p) => p.origin.wallId === id).flatMap((p) => p.polygons));
      expect(polys.length).toBeGreaterThan(0);
      return boxOf(multiPoints(polys));
    };
    const wallA = cutBoxOf('wA');
    const wallB = cutBoxOf('wB');
    expect((wallA.minX + wallA.maxX) / 2).toBeCloseTo(2, 1);
    expect(wallA.minX).toBeLessThan(2.2);
    expect(wallA.maxX).toBeGreaterThan(1.8);
    expect((wallB.minX + wallB.maxX) / 2).toBeCloseTo(8, 1);
    expect(wallB.minX).toBeLessThan(8.2);
    expect(wallB.maxX).toBeGreaterThan(7.8);
    expect(r.cut.some((c) => c.sources.some((s) => s.wallId === 'wA'))).toBe(true);
    expect(r.cut.some((c) => c.sources.some((s) => s.wallId === 'wB'))).toBe(true);
  });

  it('três trechos em degraus: os centros cortados caem nos offsets acumulados 2, 5,5 e 9', () => {
    const store = new ProjectStore(createEmptyProject());
    addWall(store, 'wA', v(2, -1), v(2, 1));
    addWall(store, 'wB', v(3.5, 1.5), v(4.5, 1.5));
    addWall(store, 'wC', v(6, 2.5), v(6, 4));
    const r = computeSection(store.project, { a: v(0, 0), b: v(8, 3), vertices: [v(4, 0), v(4, 3)], depth: 2 });
    expect(r.length).toBeCloseTo(11, 9);
    const centerOf = (id: Id): number => {
      const polys = r.cut.flatMap((c) => (c.parts ?? []).filter((p) => p.origin.wallId === id).flatMap((p) => p.polygons));
      expect(polys.length).toBeGreaterThan(0);
      const b = boxOf(multiPoints(polys));
      return (b.minX + b.maxX) / 2;
    };
    expect(centerOf('wA')).toBeCloseTo(2, 1);
    expect(centerOf('wB')).toBeCloseTo(5.5, 1);
    expect(centerOf('wC')).toBeCloseTo(9, 1);
  });

  it('a profundidade da vista vale por trecho: o que está além de cada plano local aparece só no seu trecho', () => {
    const store = new ProjectStore(createEmptyProject());
    // Atrás do trecho 1 (n = +y): parede paralela em y = 1, dentro da profundidade 1,5.
    addWall(store, 'w1', v(0, 1), v(2, 1));
    // Atrás do trecho 2 (n = -x): parede paralela em x = 1, dentro da profundidade 1,5.
    addWall(store, 'w2', v(1, 0), v(1, 3));
    const r = computeSection(store.project, { a: v(0, 0), b: v(2, 3), vertices: [v(2, 0)], depth: 1.5 });
    expect(r.length).toBeCloseTo(5, 9);
    const beyondOf = (id: Id) => r.beyond.filter((b) => b.wallId === id);
    const b1 = beyondOf('w1');
    const b2 = beyondOf('w2');
    expect(b1.length).toBeGreaterThan(0);
    expect(b2.length).toBeGreaterThan(0);
    for (const b of b1) {
      expect(b.depth).toBeGreaterThan(0.5);
      expect(b.depth).toBeLessThan(1.1);
      expect(boxOf(multiPoints(b.polygons)).maxX).toBeLessThanOrEqual(2 + 1e-6);
    }
    for (const b of b2) {
      expect(b.depth).toBeGreaterThan(0.5);
      expect(b.depth).toBeLessThan(1.1);
      expect(boxOf(multiPoints(b.polygons)).minX).toBeGreaterThanOrEqual(2 - 1e-6);
    }
  });

  it('linha reta antiga (sem vértices) continua com o mesmo resultado do corte reto', () => {
    const store = new ProjectStore(createEmptyProject());
    addWall(store, 'w', v(3, -1), v(3, 1));
    const straight = computeSection(store.project, { a: v(0, 0), b: v(6, 0), depth: 2 });
    const emptyVertices = computeSection(store.project, { a: v(0, 0), b: v(6, 0), vertices: [], depth: 2 });
    expect(emptyVertices.length).toBe(straight.length);
    expect(emptyVertices.cut).toEqual(straight.cut);
    expect(emptyVertices.beyond).toEqual(straight.beyond);
    expect(emptyVertices.silhouette).toEqual(straight.silhouette);
    expect(straight.length).toBeCloseTo(6, 9);
    expect(straight.plano).toEqual({ a: v(0, 0), b: v(6, 0), depth: 2 });
  });
});
