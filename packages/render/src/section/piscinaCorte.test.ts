import { describe, expect, it, vi } from 'vitest';
import { intersection, multiArea } from '@hestia/geom';
import { computeSection, servicoTerreno, type LinhaCorteTN } from '@hestia/engine';
import { createEmptyProject, makePool, poolTypes, type Project } from '@hestia/model';
import { LIGHT } from '../plan/types.ts';
import { buildSectionDrawList } from './build.ts';

/* Corte da piscina: caixa com hachura estrutural, água com hachura própria só dentro da caixa, internos como sólidos, terreno com hachura de terra. */
const projeto = (): Project => {
  const p = createEmptyProject('T');
  p.poolTypes = Object.fromEntries(poolTypes('pt').map((t) => [t.id, t]));
  p.elements.a = { ...makePool({ id: 'a', levelId: p.levels[0]!.id, typeId: 'pool_alvenaria', params: { center: { x: 0, y: 0 }, width: 4, length: 8 }, internals: [{ id: 'b', kind: 'bench', side: 'left', width: 3, length: 0.5, depth: 0.4 }] }), order: 0 };
  return p;
};
const lista = (p: Project) =>
  buildSectionDrawList({ project: p, section: computeSection(p, { a: { x: -5, y: 0 }, b: { x: 5, y: 0 }, depth: 4 }), viewport: { cx: 0, cy: -1, zoom: 100, width: 800, height: 600 }, theme: LIGHT, dark: false, showGrid: false } as never);

describe('corte da piscina: hachuras', () => {
  it('a caixa leva a hachura do concreto armado quando o revestimento não tem hachura', () => {
    const kinds = lista(projeto()).fills.map((f) => f.hatch?.kind);
    expect(kinds).toContain('rcConcrete');
  });
  it('a água tem hachura própria (distinta da caixa)', () => {
    const kinds = lista(projeto()).fills.map((f) => f.hatch?.kind).filter(Boolean);
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(2);
  });
  it('o terreno cortado leva hachura de terra por padrão (D8)', () => {
    const linhas: LinhaCorteTN[] = [{ terrenoId: 'tn', papel: 'cortado', fechada: true, pontos: [{ s: -5, z: 0 }, { s: 5, z: 0 }, { s: 5, z: -3 }, { s: -5, z: -3 }] }];
    vi.spyOn(servicoTerreno(), 'corte').mockReturnValue(linhas);
    const p = projeto();
    p.elements.tn = { id: 'tn', kind: 'terrain', levelId: p.levels[0]!.id, name: 'T', pontos: [0, 0, 0, 1, 0, 0, 1, 1, 0], curvas: [], quebras: [], intervaloCurvas: 1, mestraCada: 5, espessuraBase: 3, mostrarExistente: false, linhasRotulo: [], pontosCotados: [], order: 1 } as never;
    const kinds = lista(p).fills.map((f) => f.hatch?.kind);
    expect(kinds).toContain('earth');
    vi.restoreAllMocks();
  });

  it('o solo cortado não invade a caixa: nenhuma área do solo dentro da piscina cortada', () => {
    // Solo "ingênuo" que atravessa a piscina (z de -3 a 0 em toda a linha): o desenho tem de recortá-lo pela caixa, água e internos.
    const linhas: LinhaCorteTN[] = [{ terrenoId: 'tn', papel: 'cortado', fechada: true, pontos: [{ s: 0, z: 0 }, { s: 10, z: 0 }, { s: 10, z: -3 }, { s: 0, z: -3 }] }];
    vi.spyOn(servicoTerreno(), 'corte').mockReturnValue(linhas);
    const p = projeto();
    p.elements.tn = { id: 'tn', kind: 'terrain', levelId: p.levels[0]!.id, name: 'T', pontos: [0, 0, 0, 1, 0, 0, 1, 1, 0], curvas: [], quebras: [], intervaloCurvas: 1, mestraCada: 5, espessuraBase: 3, mostrarExistente: false, linhasRotulo: [], pontosCotados: [], order: 1 } as never;
    const sec = computeSection(p, { a: { x: -5, y: 0 }, b: { x: 5, y: 0 }, depth: 4 });
    const caixa = sec.cut.filter((c) => c.sources.some((o) => o.poolId !== undefined)).flatMap((c) => c.polygons);
    const solo = lista(p).fills.filter((f) => f.hatch?.kind === 'earth').flatMap((f) => f.polygons);
    expect(solo.length).toBeGreaterThan(0);
    expect(multiArea(intersection(solo, caixa))).toBeCloseTo(0, 9);
    vi.restoreAllMocks();
  });
});
