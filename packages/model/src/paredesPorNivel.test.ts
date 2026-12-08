import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { makeWall } from './wall.ts';
import { floorsOnLevel, makeFloor } from './floor.ts';
import { wallTypeUsage, wallsCrossingCut, wallsOnLevel } from './queries.ts';
import type { Project, Wall } from './types.ts';

function comParedes(): Project {
  const base = createEmptyProject('t');
  const mk = (id: string, levelId: string, order: number): Wall => ({ ...makeWall({ id, typeId: base.defaults.wallTypeId, levelId, a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }), order });
  const paredes = [mk('c', 'lv_0', 3), mk('a', 'lv_0', 1), mk('x', 'lv_1', 2), mk('b', 'lv_0', 2)];
  return { ...base, elements: { ...base.elements, ...Object.fromEntries(paredes.map((w) => [w.id, w])) } };
}

describe('wallsOnLevel em índice por projeto', () => {
  it('devolve as paredes do nível em ordem de `order`, como a varredura direta', () => {
    const p = comParedes();
    expect(wallsOnLevel(p, 'lv_0').map((w) => w.id)).toEqual(['a', 'b', 'c']);
    expect(wallsOnLevel(p, 'lv_1').map((w) => w.id)).toEqual(['x']);
    expect(wallsOnLevel(p, 'lv_9')).toEqual([]);
  });

  it('a lista é cópia: ordená-la ou esvaziá-la não muda o índice', () => {
    const p = comParedes();
    const a = wallsOnLevel(p, 'lv_0');
    a.reverse();
    a.length = 1;
    expect(wallsOnLevel(p, 'lv_0').map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });

  it('outro objeto de projeto (edição) é reindexado', () => {
    const p = comParedes();
    expect(wallsOnLevel(p, 'lv_1')).toHaveLength(1);
    const { x, ...resto } = p.elements;
    void x;
    const q: Project = { ...p, elements: resto };
    expect(wallsOnLevel(q, 'lv_1')).toHaveLength(0);
    expect(wallTypeUsage(q, q.defaults.wallTypeId)).toBe(3);
    expect(wallTypeUsage(p, p.defaults.wallTypeId)).toBe(4);
  });
});

describe('pisos por nível e paredes que cruzam o corte, em cache por projeto', () => {
  it('floorsOnLevel agrupa por nível, ordena por `order` e devolve cópia', () => {
    const base = createEmptyProject('t');
    const mk = (id: string, levelId: string, order: number) => ({ ...makeFloor({ id, typeId: Object.keys(base.floorTypes)[0]!, levelId, boundary: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }), order });
    const pisos = [mk('f2', 'lv_0', 2), mk('f1', 'lv_0', 1), mk('g', 'lv_1', 1)];
    const p: Project = { ...base, elements: { ...base.elements, ...Object.fromEntries(pisos.map((f) => [f.id, f])) } };
    expect(floorsOnLevel(p, 'lv_0').map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(floorsOnLevel(p, 'lv_1').map((f) => f.id)).toEqual(['g']);
    floorsOnLevel(p, 'lv_0').length = 0;
    expect(floorsOnLevel(p, 'lv_0')).toHaveLength(2);
  });

  it('wallsCrossingCut dá o mesmo na segunda chamada e a lista é cópia', () => {
    const base = comParedes();
    // Parede alta do térreo (lv_0), que atravessa o plano de corte do pavimento de cima.
    const alta: Wall = { ...(base.elements.a as Wall), height: 30 };
    const p: Project = { ...base, elements: { ...base.elements, a: alta } };
    const a = wallsCrossingCut(p, 'lv_1');
    expect(a.map((w) => w.id)).toContain('a');
    expect(wallsCrossingCut(p, 'lv_1').map((w) => w.id)).toEqual(a.map((w) => w.id));
    a.length = 0;
    expect(wallsCrossingCut(p, 'lv_1').map((w) => w.id)).not.toEqual([]);
    expect(wallsCrossingCut(p, 'lv_inexistente')).toEqual([]);
  });
});
