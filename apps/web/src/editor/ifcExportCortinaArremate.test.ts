// D27 (2ª parte): sobra pequena ao lado/acima da porta na parede cortina, no ajuste de grade, fechada com perfil de arremate.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import { createEmptyProject, makeWall, ProjectStore, type OpeningType, type WallType } from '@hestia/model';
import {
  CLOSED,
  computeSection,
  definirGerenciadorDaCortina,
  esquadriasDaCortina,
  instalarDespachoKernel,
  modeloDaEsquadriaCortina,
  projectParts,
  removerDespachoKernel,
  servicoCortina,
} from '@hestia/engine';
import { ifcGeometryOf, projectIfcComAvisos } from './ifcExport.ts';

const TS = new Date('2026-01-01T00:00:00Z');
const bytes = readFileSync(new URL('../../../../packages/geom/assets/geom_wasm.wasm', import.meta.url));
let ger: GerenciadorKernelV2 | null = null;

beforeAll(async () => {
  ger = await GerenciadorKernelV2.dosBytes(bytes);
  instalarDespachoKernel({ gerenciador: () => ger, config: () => ({ fatiaA: true, fatiaB: true, sombra: false }) });
  definirGerenciadorDaCortina(() => ger);
});
afterAll(() => {
  servicoCortina().encerrar();
  definirGerenciadorDaCortina(() => null);
  removerDespachoKernel();
});

/** Cortina de 4 módulos iguais de `modulo` metros, uma linha horizontal em 2,4 m e porta no módulo 1 (segundo módulo). */
function cena(modulo: number, porta: number, alturaPorta = 2.1): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  const base = s.project;
  const tipo: WallType = {
    ...base.wallTypes.wt_alv14!,
    id: 'wt_ct',
    name: 'Cortina teste',
    family: 'curtain',
    curtain: {
      depth: 0.1,
      u: { mode: 'fixedNumber', count: 4 },
      v: { mode: 'manual', positions: [2.4], anchor: 'start' },
      mullions: {
        interiorVertical: 'mul_ret_50x100',
        interiorHorizontal: 'mul_ret_50x100',
        borderStart: 'mul_ret_50x100',
        borderEnd: 'mul_ret_50x100',
        borderBottom: 'mul_ret_50x100',
        borderTop: 'mul_ret_50x100',
        corner: null,
        joinPriority: 'vertical',
      },
      defaultPanelTypeId: 'pnl_vidro_10',
    },
    layers: [],
    strips: [],
    wrapInserts: 'none',
    wrapEnds: 'none',
  };
  s.exec({ type: 'upsertWallType', wallType: tipo });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'ct1', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: modulo * 4, y: 0 }, height: 3 }) });
  const t: OpeningType = { ...(base.openingTypes.ot_pgiro90 as OpeningType), id: 'ot_pd27', width: porta, height: alturaPorta, nominalRef: 'opening' };
  s.exec({ type: 'upsertOpeningType', openingType: t });
  s.exec({
    type: 'setCellOpening',
    wallId: 'ct1',
    i: 1,
    j: 0,
    openingTypeId: 'ot_pd27',
    flipHand: false,
    flipFacing: false,
    mark: 'T',
    fit: 'grid',
    align: 'center',
    fundir: true,
  });
  return s;
}

/** Maior faixa aberta entre os sólidos dados e as faces dos montantes, ao longo do eixo (m). */
function maiorFaixaAberta(faceA: number, faceB: number, solidos: Array<[number, number]>): number {
  const ordenados = solidos
    .map(([a, b]): [number, number] => [Math.min(a, b), Math.max(a, b)])
    .sort((a, b) => a[0] - b[0]);
  let cursor = faceA;
  let maior = 0;
  for (const [a, b] of ordenados) {
    if (a > cursor) maior = Math.max(maior, a - cursor);
    cursor = Math.max(cursor, b);
  }
  if (faceB > cursor) maior = Math.max(maior, faceB - cursor);
  return maior;
}

const CASOS = [
  { modulo: 1.0, porta: 0.8, faceEsq: 1.025, faceDir: 1.975, s0: 1.029, s1: 1.829 },
  { modulo: 1.1, porta: 0.9, faceEsq: 1.125, faceDir: 2.175, s0: 1.129, s1: 2.029 },
  { modulo: 1.3, porta: 1.2, faceEsq: 1.325, faceDir: 2.575, s0: 1.329, s1: 2.529 },
];

describe('D27: arremate da sobra pequena ao lado da porta', () => {
  for (const caso of CASOS) {
    it(`módulo ${caso.modulo} m, porta ${caso.porta} m: fecha a sobra, mantém a largura do tipo e sai no corte e no IFC`, () => {
      const s = cena(caso.modulo, caso.porta);
      const p = s.project;
      const es = esquadriasDaCortina(p);
      expect(es).toHaveLength(1);
      const e = es[0]!;
      const q = e.porta;
      expect(q.s0).toBeCloseTo(caso.s0, 3);
      expect(q.s1).toBeCloseTo(caso.s1, 3);
      expect(q.s1 - q.s0).toBeCloseTo(caso.porta, 3);

      const m = modeloDaEsquadriaCortina(p, e);
      const mid = (q.s0 + q.s1) / 2;
      const arremate = m.parts.find((x) => x.id === 'arremate-right');
      expect(arremate).toBeDefined();
      expect(arremate!.role).toBe('jamb');
      expect(arremate!.material).toBe('frame');
      expect(arremate!.materialId).toBe('mat_aluminio');
      // Mesma profundidade do perfil da cortina (montante 50 × 100 mm).
      expect(arremate!.box.s1 - arremate!.box.s0).toBeCloseTo(0.1, 6);
      // Da borda do vão até a face do montante, da base ao topo do vão.
      expect(mid + arremate!.box.t0).toBeCloseTo(caso.s1, 3);
      expect(mid + arremate!.box.t1).toBeCloseTo(caso.faceDir, 3);
      expect(arremate!.box.z0).toBeCloseTo(0, 6);
      expect(arremate!.box.z1).toBeCloseTo(q.z1 - q.z0, 6);

      // Não sobra faixa aberta maior que 5 mm entre a porta/arremate e as faces dos montantes.
      const faixa = maiorFaixaAberta(caso.faceEsq, caso.faceDir, [
        [q.s0, q.s1],
        [mid + arremate!.box.t0, mid + arremate!.box.t1],
      ]);
      expect(faixa).toBeLessThanOrEqual(0.005 + 1e-6);

      // A peça entra no corte/elevação pelo modelo único.
      const sec = computeSection(p, { a: { x: 0, y: -5 }, b: { x: caso.modulo * 4, y: -5 }, depth: 20 }, ['lv_0']);
      const ab = sec.openings.find((o) => o.openingId.startsWith('cortina-esq|'));
      expect(ab).toBeDefined();
      expect(ab!.model.parts.some((x) => x.id === 'arremate-right' && x.role === 'jamb')).toBe(true);
      expect(projectParts(ab!.model, 's', CLOSED).some((x) => x.part.id === 'arremate-right')).toBe(true);

      // E no IFC exportado, com o material do montante vizinho.
      const { texto, avisos } = projectIfcComAvisos(p, TS, 'pt');
      expect(avisos).toEqual([]);
      expect(texto).toContain('IFCDOOR');
      const geo = ifcGeometryOf(p);
      const parts = geo.curtains?.walls[0]?.openings?.[0]?.parts ?? [];
      const arremateIfc = parts.find((x) => x.role === 'jamb' && x.materialId === 'mat_aluminio');
      expect(arremateIfc).toBeDefined();
      expect(arremateIfc!.t0).toBeCloseTo(q.s1 - mid, 3);
      expect(arremateIfc!.t1).toBeCloseTo(caso.faceDir - mid, 3);
      expect((texto.match(/IFCEXTRUDEDAREASOLID\(/g) ?? []).length).toBeGreaterThanOrEqual(parts.length);
    });
  }
});

describe('D27: arremate da sobra pequena acima da porta', () => {
  it('bandeira de 0,075 m (menor que o limiar) fecha a faixa aberta acima do vão', () => {
    // Módulo 1,3 m, porta 0,9 × 2,30 m: a sobra acima vai de 2,30 a 2,375 m (face da travessa em 2,4 m).
    const s = cena(1.3, 0.9, 2.3);
    const p = s.project;
    const e = esquadriasDaCortina(p)[0]!;
    const q = e.porta;
    expect(q.s0).toBeCloseTo(1.5, 3);
    expect(q.s1).toBeCloseTo(2.4, 3);
    expect(q.z1).toBeCloseTo(2.3, 3);
    const m = modeloDaEsquadriaCortina(p, e);
    const topo = m.parts.find((x) => x.id === 'arremate-top');
    expect(topo).toBeDefined();
    expect(topo!.role).toBe('head');
    expect(topo!.material).toBe('frame');
    expect(topo!.materialId).toBe('mat_aluminio');
    expect(q.z0 + topo!.box.z0).toBeCloseTo(2.3, 3);
    expect(q.z0 + topo!.box.z1).toBeCloseTo(2.375, 3);
    const faixa = maiorFaixaAberta(2.3, 2.375, [[q.z0 + topo!.box.z0, q.z0 + topo!.box.z1]]);
    expect(faixa).toBeLessThanOrEqual(0.005 + 1e-6);
  });
});
