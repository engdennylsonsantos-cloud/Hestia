import { createEmptyProject, makeWall, type Component, type Project, type Wall } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { difereSoEmComponentes, projetoParaGeometriaDoNivel } from './projetoDaObra.ts';

const comp = (id: string, x = 0): Component => ({ id, kind: 'component', familyId: 'f', typeId: null, levelId: 'lv_0', order: 0, x, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' }) as Component;
const parede = (id: string): Wall => ({ ...makeWall({ id, typeId: createEmptyProject('t').defaults.wallTypeId, levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }), order: 0 });
const com = (p: Project, ...els: Array<Component | Wall>): Project => ({ ...p, elements: { ...p.elements, ...Object.fromEntries(els.map((e) => [e.id, e])) } });

describe('projeto da obra (resultados do nível não dependem de componentes)', () => {
  const base = com(createEmptyProject('t'), parede('w1'));

  it('só componentes mudaram: adicionar, mover e remover', () => {
    const a = com(base, comp('c1'));
    expect(difereSoEmComponentes(base, a)).toBe(true);
    expect(difereSoEmComponentes(a, com(a, comp('c1', 3)))).toBe(true);
    const { c1, ...semC1 } = a.elements;
    void c1;
    expect(difereSoEmComponentes(a, { ...a, elements: semC1 })).toBe(true);
    expect(difereSoEmComponentes(a, a)).toBe(true);
    expect(difereSoEmComponentes(a, { ...com(a, comp('c9')), nextOrder: a.nextOrder + 1 })).toBe(true); // o contador de ordem sobe a cada elemento novo
  });

  it('parede nova, parede editada, parede removida ou outro campo do projeto mudam o resultado', () => {
    expect(difereSoEmComponentes(base, com(base, parede('w2')))).toBe(false);
    expect(difereSoEmComponentes(base, com(base, { ...(base.elements.w1 as Wall), b: { x: 2, y: 0 } }))).toBe(false);
    const { w1, ...semParede } = base.elements;
    void w1;
    expect(difereSoEmComponentes(base, { ...base, elements: semParede })).toBe(false);
    expect(difereSoEmComponentes(base, { ...base, name: 'outro' })).toBe(false);
    expect(difereSoEmComponentes(base, { ...base, levels: [...base.levels] })).toBe(false);
  });

  it('a cadeia de edições de componentes devolve sempre o mesmo projeto de referência; uma parede nova vira a referência', () => {
    const p0 = com(createEmptyProject('t'), parede('w1'));
    expect(projetoParaGeometriaDoNivel(p0)).toBe(p0);
    const p1 = com(p0, comp('c1'));
    const p2 = com(p1, comp('c2'));
    expect(projetoParaGeometriaDoNivel(p1)).toBe(p0);
    expect(projetoParaGeometriaDoNivel(p2)).toBe(p0);
    const p3 = com(p2, parede('w2'));
    expect(projetoParaGeometriaDoNivel(p3)).toBe(p3);
    expect(projetoParaGeometriaDoNivel(com(p3, comp('c3')))).toBe(p3);
  });

  it('um projeto sintético (parede promovida pela junção com parceiras) entre dois reais não derruba a referência', () => {
    const p0 = com(createEmptyProject('t'), parede('w9'));
    expect(projetoParaGeometriaDoNivel(p0)).toBe(p0);
    const sintetico = com(p0, { ...(p0.elements.w9 as Wall), b: { x: 7, y: 0 } });
    expect(projetoParaGeometriaDoNivel(sintetico)).toBe(sintetico);
    const p1 = com(p0, comp('c1'));
    expect(projetoParaGeometriaDoNivel(p1)).toBe(p0);
  });
});
