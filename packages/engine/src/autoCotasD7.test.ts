import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeRoof, makeSlab, makeWall, type Dimension, type Project, type Vec2 } from '@hestia/model';
import { cotasAutomaticas } from './autoCotas.ts';

/** Fixtures mínimas para o contorno de lajes/coberturas (com balanço) e as cadeias internas principais. */
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  { x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 },
];

function parede(s: ProjectStore, id: string, a: Vec2, b: Vec2): void {
  s.exec({
    type: 'addWall',
    wall: makeWall({ id, typeId: 'wt_alv14', levelId: 'lv_0', a, b, flipped: true, joinStart: { kind: 'butt', flip: false }, joinEnd: { kind: 'butt', flip: false } }),
  });
}

function sala(): Project {
  const s = new ProjectStore(createEmptyProject());
  parede(s, 's', { x: 0, y: 0 }, { x: 6, y: 0 });
  parede(s, 'l', { x: 6, y: 0 }, { x: 6, y: 4 });
  parede(s, 'n', { x: 6, y: 4 }, { x: 0, y: 4 });
  parede(s, 'o', { x: 0, y: 4 }, { x: 0, y: 0 });
  return s.project;
}

const comp = (d: Dimension): number => Math.round(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) * 1000) / 1000;

describe('D-7: cotas automáticas de lajes e coberturas', () => {
  it('nível só com laje (vista de cobertura): cota o contorno e o balanço em cada lado', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addSlab', slab: makeSlab({ id: 'l1', typeId: 'ls_mac12', levelId: 'lv_0', boundary: rect(-0.5, -0.4, 6.5, 4.4) }) });
    const sul = cotasAutomaticas(s.project, 'lv_0', { lados: 'sul', aberturas: false, geral: false });
    expect(sul.map(comp)).toEqual([7]);
    // A primeira linha parte do balanço mais saliente da laje (-0,40 m), não da parede inexistente.
    for (const c of sul) expect(c.a.y).toBeCloseTo(-0.4, 6);
    const leste = cotasAutomaticas(s.project, 'lv_0', { lados: 'leste', aberturas: false, geral: false });
    expect(leste.map(comp)).toEqual([4.8]);
    for (const c of leste) expect(c.a.x).toBeCloseTo(6.5, 6);
  });

  it('paredes + laje/telhado: o total e a linha de base incluem o balanço além das faces da parede', () => {
    const s = new ProjectStore(sala());
    s.exec({ type: 'addSlab', slab: makeSlab({ id: 'l1', typeId: 'ls_mac12', levelId: 'lv_0', boundary: rect(-0.2, -0.2, 6.2, 4.2) }) });
    s.exec({ type: 'addRoof', roof: makeRoof({ id: 'r1', typeId: 'rt_ceramica', levelId: 'lv_0', boundary: rect(-0.6, -0.6, 6.6, 4.6) }) });
    const sul = cotasAutomaticas(s.project, 'lv_0', { lados: 'sul', aberturas: false, paredes: false, geometria: false });
    expect(sul).toHaveLength(1);
    expect(comp(sul[0]!)).toBe(7.2);
    expect(sul[0]!.a.y).toBeCloseTo(-0.6, 6);
    expect(sul[0]!.b.y).toBeCloseTo(-0.6, 6);
  });

  it('contraste: sem contornos de placa as mesmas paredes medem só o contorno das paredes', () => {
    const s = new ProjectStore(sala());
    s.exec({ type: 'addSlab', slab: makeSlab({ id: 'l1', typeId: 'ls_mac12', levelId: 'lv_0', boundary: rect(-0.2, -0.2, 6.2, 4.2) }) });
    const sul = cotasAutomaticas(s.project, 'lv_0', { lados: 'sul', aberturas: false, paredes: false, geometria: false, contornos: false });
    expect(sul.map(comp)).toEqual([6.184]);
  });

  it('cadeias internas principais (opção `internas`): uma horizontal e uma vertical pelo meio, com vãos e espessuras', () => {
    const s = new ProjectStore(sala());
    parede(s, 'div-v', { x: 3, y: 0 }, { x: 3, y: 4 });
    parede(s, 'div-h', { x: 0, y: 2 }, { x: 3, y: 2 });
    const sem = cotasAutomaticas(s.project, 'lv_0', { aberturas: false, paredes: false, geometria: false, geral: false });
    expect(sem).toEqual([]);
    const com = cotasAutomaticas(s.project, 'lv_0', { aberturas: false, paredes: false, geometria: false, geral: false, internas: true });
    expect(com.filter((d) => d.id.includes('-interna-h-')).map(comp)).toEqual([2.816, 2.816]);
    expect(com.filter((d) => d.id.includes('-interna-v-')).map(comp)).toEqual([1.816, 1.816]);
    // As horizontais ficam na linha do meio da planta (y = 2) e as verticais em x = 3.
    for (const d of com.filter((x) => x.id.includes('-interna-h-'))) {
      expect(d.a.y).toBeCloseTo(2, 6);
      expect(d.b.y).toBeCloseTo(2, 6);
    }
    for (const d of com.filter((x) => x.id.includes('-interna-v-'))) {
      expect(d.a.x).toBeCloseTo(3, 6);
      expect(d.b.x).toBeCloseTo(3, 6);
    }
    // As pontas continuam associativas às faces das paredes.
    const ids = new Set(com.flatMap((d) => [d.refs?.a, d.refs?.b]).filter((r) => r && 'elementId' in r).map((r) => (r as { elementId: string }).elementId));
    expect(ids.has('div-v')).toBe(true);
    expect(ids.has('div-h')).toBe(true);
  });

  it('uma sala sem divisórias internas não ganha cadeia interna redundante', () => {
    const sem = cotasAutomaticas(sala(), 'lv_0', { aberturas: false, paredes: false, geometria: false, geral: false, internas: true });
    expect(sem).toEqual([]);
  });
});
