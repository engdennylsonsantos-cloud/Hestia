import { describe, expect, it } from 'vitest';
import { multiArea, ringArea, type Vec2 } from '@hestia/geom';
import {
  createEmptyProject,
  familiaDaBiblioteca,
  makeCeiling,
  makeLevel,
  makeRoof,
  makeSlab,
  type Component,
  type Project,
  type Slab,
} from '@hestia/model';
import { caixaDoComponente, aberturasVerticaisNoZ, resolverComponente } from './index.ts';
import { resolveCeilings } from '../ceilings.ts';
import { resolveRoofs, roofTopAt } from '../roofs.ts';
import { resolveSlabs } from '../slabs.ts';
import { computeSection } from '../section.ts';

const FAMILIA = 'fam_churrasqueira_bancada';

const QUADRADO: Vec2[] = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 4 },
  { x: 0, y: 4 },
];

function projeto(extra: Partial<Component> = {}): Project {
  const p = createEmptyProject('Chaminé');
  const fam = familiaDaBiblioteca(FAMILIA)!;
  p.componentFamilies = { [FAMILIA]: structuredClone(fam) };
  p.levels.push(makeLevel({ id: 'lv_2', name: 'Cobertura alta', elevation: 6 }));
  const chamine: Component = {
    id: 'ch',
    kind: 'component',
    familyId: FAMILIA,
    typeId: null,
    levelId: 'lv_0',
    order: 1,
    x: 1,
    y: 1,
    z: 0,
    rotation: 0,
    mirrored: false,
    mark: 'CH',
    topLevelId: 'lv_1',
    ...extra,
  };
  p.elements.ch = chamine;
  return p;
}

function lajes(p: Project, levelId = 'lv_1'): Slab {
  const slab: Slab = {
    ...makeSlab({ id: 'laje', typeId: 'ls_mac15', levelId, boundary: QUADRADO }),
    order: 2,
  };
  p.elements.laje = slab;
  return slab;
}

const LITERAL_HOLE_AREA_AT_3 = 0.4203755102040816; // (6280/7 mm × 3280/7 mm) em m²: seção a 3,00 m + 20 mm por lado

describe('chaminé até a cobertura + 0,60 m (0.2.9)', () => {
  it('topo ligado ao nível da cobertura + 0,60 m: altura total literal 3600 mm e topo em 3,60 m', () => {
    const p = projeto();
    const c = p.elements.ch as Component;
    const res = resolverComponente(p, c);
    expect(res.erros).toEqual([]);
    expect(res.env.A).toBe(3600);
    const caixa = caixaDoComponente(p, c, res)!;
    expect(caixa.max[2]).toBeCloseTo(3.6, 6);
    expect(caixa.min[2]).toBeCloseTo(0, 6);
  });

  it('fura a laje e o forro atravessados com a seção da chaminé na cota + folga de 20 mm por lado', () => {
    const p = projeto();
    lajes(p);
    p.elements.forro = { ...makeCeiling({ id: 'forro', typeId: 'ct_gesso', levelId: 'lv_0', boundary: QUADRADO }), order: 3 };
    const sl = resolveSlabs(p, 'lv_1')[0]!;
    expect(multiArea(sl.polygon)).toBeCloseTo(16 - LITERAL_HOLE_AREA_AT_3, 9);
    expect(sl.polygon[0]!.length).toBeGreaterThan(1); // contorno + furo
    const furo = sl.polygon[0]![1]!;
    const xs = furo.map((q) => q.x);
    const ys = furo.map((q) => q.y);
    expect(Math.min(...xs)).toBeCloseTo(1.1514285714, 6);
    expect(Math.max(...xs)).toBeCloseTo(2.0485714286, 6);
    expect(Math.min(...ys)).toBeCloseTo(1.0657142857, 6);
    expect(Math.max(...ys)).toBeCloseTo(1.5342857143, 6);
    // Forro do térreo (cota 2,60 m): também é atravessado e recortado.
    const forro = resolveCeilings(p, 'lv_0')[0]!;
    const areaForro = multiArea(forro.polygon);
    expect(areaForro).toBeLessThan(16);
    expect(forro.polygon[0]!.length).toBeGreaterThan(1);
    // A abertura é derivada: o hospedeiro gravado continua sem furos.
    expect((p.elements.laje as Slab).holes).toEqual([]);
  });

  it('fura a cobertura (telhado) que atravessa e o quantitativo desconta o furo', () => {
    const p = projeto();
    p.elements.telhado = {
      ...makeRoof({ id: 'telhado', typeId: 'rt_ceramica', levelId: 'lv_1', boundary: QUADRADO, shape: 'hip', slopePercent: 30 }),
      order: 4,
    };
    const r = resolveRoofs(p, 'lv_1')[0]!;
    expect(r.problem).toBeUndefined();
    expect(r.componentHoles).toHaveLength(1);
    expect(Math.abs(ringArea(r.componentHoles![0]!))).toBeCloseTo(LITERAL_HOLE_AREA_AT_3, 9);
    const areaPlanas = r.planes.reduce((s, pl) => s + multiArea(pl.polygon), 0);
    expect(areaPlanas).toBeCloseTo(16 - LITERAL_HOLE_AREA_AT_3, 6);
    expect(roofTopAt(r, { x: 1.6, y: 1.3 })).toBeNull();
  });

  it('muda o nível do topo (e a cota dele): a altura acompanha', () => {
    const p = projeto({ topLevelId: 'lv_2' });
    const c = p.elements.ch as Component;
    expect(resolverComponente(p, c).env.A).toBe(6600); // 6,00 m + 0,60 m
    const mudado: Project = { ...p, levels: p.levels.map((l) => (l.id === 'lv_2' ? { ...l, elevation: 4.5 } : l)) };
    expect(resolverComponente(mudado, c).env.A).toBe(5100); // 4,50 m + 0,60 m
    const paraCobertura: Component = { ...c, topLevelId: 'lv_1' };
    expect(resolverComponente(p, paraCobertura).env.A).toBe(3600);
  });

  it('altura fixa continua funcionando (A de 2800 mm, sem seguir o nível) e o corte e a seção acompanham', () => {
    const p = projeto({ values: { restricaoTopo: 'alturaFixa' } });
    const c = p.elements.ch as Component;
    const res = resolverComponente(p, c);
    expect(res.env.A).toBe(2800);
    expect(caixaDoComponente(p, c, res)!.max[2]).toBeCloseTo(2.8, 6);
    // O corpo ainda fica abaixo da laje de lv_1 (3,00 m): não abre furo nela.
    lajes(p);
    expect(resolveSlabs(p, 'lv_1')[0]!.polygon).toHaveLength(1);
    expect(aberturasVerticaisNoZ(p, 3.0)).toHaveLength(0);
    // Seção/elevação: a peça aparece com o topo em 2,80 m (sem a laje, que está em 3,00 m).
    const semLaje = projeto({ values: { restricaoTopo: 'alturaFixa' } });
    const sec = computeSection(semLaje, { a: { x: 1.6, y: -1 }, b: { x: 1.6, y: 5 }, depth: 8 });
    expect(sec.zMax).toBeCloseTo(2.8, 6);
  });

  it('chapéu/coifa é opcional (chapeu liga/desliga a peça e o quantitativo de peças acompanha)', () => {
    const com = projeto();
    const sem = projeto({ values: { chapeu: false } });
    const pecasCom = resolverComponente(com, com.elements.ch as Component).pecas.filter((q) => !q.vazio);
    const pecasSem = resolverComponente(sem, sem.elements.ch as Component).pecas.filter((q) => !q.vazio);
    expect(pecasCom.some((q) => q.id === 'chapeu')).toBe(true);
    expect(pecasSem.some((q) => q.id === 'chapeu')).toBe(false);
    expect(pecasCom.length).toBe(pecasSem.length + 1);
  });
});
