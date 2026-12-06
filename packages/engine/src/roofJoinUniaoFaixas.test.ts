import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ativarKernelExperimental,
  desativarKernelExperimental,
  intersection,
  multiArea,
  pointInMulti,
  triangulate,
  type Vec2,
} from '@hestia/geom';
import { ProjectStore, createEmptyProject, makeRoof, type Project } from '@hestia/model';
import { planeZ, resolveRoofs, roofTopAt, sectionOfRoofs, type ResolvedRoof } from './index.ts';
import { boundaryDistance } from './roofGeom.ts';

function toArrayBuffer(dados: Uint8Array): ArrayBuffer {
  return dados.buffer.slice(dados.byteOffset, dados.byteOffset + dados.byteLength) as ArrayBuffer;
}

const BUG_PROJECT_PATH = join(homedir(), 'hestia-tools', 'uniao-telhados', 'projeto-bug.hestia.json');

function fallbackBugProject(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({
    type: 'addRoof',
    roof: makeRoof({
      id: 't_2599ed554y',
      typeId: 'rt_ceramica',
      levelId: 'lv_0',
      heightOffset: 2.8,
      shape: 'edges',
      slopePercent: 80,
      dir: { x: 1, y: 0 },
      edgeSlopes: [null, 80, 80, 80],
      edgeOverhangs: [0.5, 0.5, 0.5, 0.5],
      joinOthers: true,
      boundary: [
        { x: 0.8588846842447917, y: 2.2993621826171875 },
        { x: 8.283146158854166, y: 2.2993621826171875 },
        { x: 8.283146158854166, y: 9.525128682454426 },
        { x: 0.8588846842447917, y: 9.525128682454426 },
      ],
    }),
  });
  s.exec({
    type: 'addRoof',
    roof: makeRoof({
      id: 't_528f658fen',
      typeId: 'rt_ceramica',
      levelId: 'lv_0',
      heightOffset: 3.0,
      shape: 'edges',
      slopePercent: 30,
      dir: { x: 1, y: 0 },
      edgeSlopes: [30, null, 30, null],
      edgeOverhangs: [0.5, 0.5, 0.5, 0.5],
      joinOthers: true,
      boundary: [
        { x: 5.906989542643228, y: 3.624959309895832 },
        { x: 8.783587767356137, y: 3.624959309895832 },
        { x: 8.783587767356137, y: 6.463216052023748 },
        { x: 5.906989542643228, y: 6.463216052023748 },
      ],
    }),
  });
  return s.project;
}

function loadBugProject(): Project {
  if (existsSync(BUG_PROJECT_PATH)) {
    return JSON.parse(readFileSync(BUG_PROJECT_PATH, 'utf8')) as Project;
  }
  return fallbackBugProject();
}

function withJoinOthers(p: Project, joinOthers: boolean): Project {
  const clone = structuredClone(p);
  for (const el of Object.values(clone.elements)) {
    if (el.kind === 'roof') el.joinOthers = joinOthers;
  }
  return clone;
}

function strictlyInsideRoof(r: ResolvedRoof, p: Vec2, margin = 2e-6): number | null {
  for (const pl of r.planes) {
    if (pointInMulti(p, pl.polygon) && boundaryDistance(pl.polygon, p) > margin) {
      return planeZ(pl, p);
    }
  }
  return null;
}

/** Verifica que nenhum triângulo (centroide) nem ponto interior (vértice/meio de aresta) de `target` está abaixo da superfície de `otherRef`. */
function expectNotBelow(target: ResolvedRoof, otherRef: ResolvedRoof, tol = 1e-3): void {
  for (const pl of target.planes) {
    for (const poly of pl.polygon) {
      for (const ring of poly) {
        for (const v of ring) {
          const zOther = strictlyInsideRoof(otherRef, v);
          if (zOther !== null) {
            expect(planeZ(pl, v)).toBeGreaterThanOrEqual(zOther - tol);
          }
        }
      }
      const { positions, indices } = triangulate(poly);
      for (let i = 0; i < indices.length; i += 3) {
        const i0 = indices[i]! * 2;
        const i1 = indices[i + 1]! * 2;
        const i2 = indices[i + 2]! * 2;
        const a: Vec2 = { x: positions[i0]!, y: positions[i0 + 1]! };
        const b: Vec2 = { x: positions[i1]!, y: positions[i1 + 1]! };
        const c: Vec2 = { x: positions[i2]!, y: positions[i2 + 1]! };
        const centroid: Vec2 = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
        const zCentroid = roofTopAt(otherRef, centroid);
        if (zCentroid !== null) {
          expect(planeZ(pl, centroid)).toBeGreaterThanOrEqual(zCentroid - tol);
        }
        const midpoints: Vec2[] = [
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 },
          { x: (c.x + a.x) / 2, y: (c.y + a.y) / 2 },
        ];
        for (const pt of midpoints) {
          const zOther = strictlyInsideRoof(otherRef, pt);
          if (zOther !== null) {
            expect(planeZ(pl, pt)).toBeGreaterThanOrEqual(zOther - tol);
          }
        }
      }
    }
  }
}

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

const rot = (p: Vec2, angleRad: number): Vec2 => ({
  x: p.x * Math.cos(angleRad) - p.y * Math.sin(angleRad),
  y: p.x * Math.sin(angleRad) + p.y * Math.cos(angleRad),
});

describe('união de telhados — sem faixas residuais abaixo da interseção (kernel Rust)', () => {
  beforeAll(async () => {
    const bytes = readFileSync(new URL('../../geom/assets/geom_wasm.wasm', import.meta.url));
    const st = await ativarKernelExperimental({ bytes: toArrayBuffer(bytes) });
    expect(st.ativo).toBe(true);
  });

  afterAll(() => {
    desativarKernelExperimental();
  });

  it('projeto-bug: secundário t_528f658fen não deixa faixas/triângulos abaixo de t_2599ed554y nem aparece em x=6,5', () => {
    const proj = loadBugProject();
    const joined = resolveRoofs(proj, 'lv_0');
    const separate = resolveRoofs(withJoinOthers(proj, false), 'lv_0');

    const mainJ = joined.find((r) => r.roofId === 't_2599ed554y')!;
    const secJ = joined.find((r) => r.roofId === 't_528f658fen')!;
    const mainRef = separate.find((r) => r.roofId === 't_2599ed554y')!;
    const secRef = separate.find((r) => r.roofId === 't_528f658fen')!;

    expectNotBelow(secJ, mainRef);
    expectNotBelow(mainJ, secRef);

    const valleys = secJ.lines.filter((l) => l.kind === 'valley');
    expect(valleys).toHaveLength(2);

    const secCut = sectionOfRoofs(joined, { a: { x: 6.5, y: 2 }, b: { x: 6.5, y: 8 }, depth: 1 });
    expect(secCut.cut.filter((c) => c.roofId === 't_528f658fen')).toHaveLength(0);
  });

  it('bordas compartilhadas com coordenadas não inteiras não geram faixas de 1 µm', () => {
    const s = new ProjectStore(createEmptyProject());
    const x0 = 5.906989542643228;
    const y0 = 3.624959309895832;
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'main',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 2.8,
        shape: 'shed',
        slopePercent: 80,
        dir: { x: -1, y: 0 },
        joinOthers: true,
        boundary: rect(x0, y0, 8.283146158854166, 9.525128682454426),
      }),
    });
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'sec',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 3.0,
        shape: 'edges',
        slopePercent: 30,
        dir: { x: 1, y: 0 },
        edgeSlopes: [30, null, 30, null],
        joinOthers: true,
        boundary: rect(x0, y0, 8.783587767356137, 6.463216052023748),
      }),
    });

    const joined = resolveRoofs(s.project, 'lv_0');
    const separate = resolveRoofs(withJoinOthers(s.project, false), 'lv_0');
    expectNotBelow(joined[1]!, separate[0]!);
    expectNotBelow(joined[0]!, separate[1]!);
  });

  it('telhado secundário rotacionado (30°) é cortado na interseção sem espigões residuais', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'main',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 2.8,
        shape: 'shed',
        slopePercent: 80,
        dir: { x: -1, y: 0 },
        joinOthers: true,
        boundary: rect(0, 0, 10, 10),
      }),
    });
    const ang = Math.PI / 6;
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'sec',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 3.0,
        shape: 'gable',
        slopePercent: 30,
        dir: rot({ x: 1, y: 0 }, ang),
        joinOthers: true,
        boundary: rect(4, 1, 12, 5).map((p) => rot(p, ang)),
      }),
    });

    const joined = resolveRoofs(s.project, 'lv_0');
    const separate = resolveRoofs(withJoinOthers(s.project, false), 'lv_0');
    expectNotBelow(joined[1]!, separate[0]!);
    expectNotBelow(joined[0]!, separate[1]!);
    for (const a of joined[0]!.planes) {
      for (const b of joined[1]!.planes) {
        expect(multiArea(intersection(a.polygon, b.polygon))).toBeLessThan(1e-5);
      }
    }
  });

  it('telhado com claraboia (furo) e união de 3 telhados sobrepostos preservam a superfície máxima', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'r1',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 2.8,
        shape: 'gable',
        slopePercent: 60,
        dir: { x: 1, y: 0 },
        joinOthers: true,
        boundary: rect(0, 0, 10, 8),
        holes: [rect(2, 2, 4, 6)],
      }),
    });
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'r2',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 3.0,
        shape: 'gable',
        slopePercent: 35,
        dir: { x: 0, y: 1 },
        joinOthers: true,
        boundary: rect(6, 1, 12, 7),
      }),
    });
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'r3',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 3.4,
        shape: 'hip',
        slopePercent: 45,
        dir: { x: 1, y: 0 },
        joinOthers: true,
        boundary: rect(3, 3, 9, 9),
      }),
    });

    const joined = resolveRoofs(s.project, 'lv_0');
    const separate = resolveRoofs(withJoinOthers(s.project, false), 'lv_0');
    for (let i = 0; i < joined.length; i++) {
      for (let j = 0; j < separate.length; j++) {
        if (i === j) continue;
        expectNotBelow(joined[i]!, separate[j]!);
      }
    }
  });

  it('telhados coplanares na mesma cota: o de menor índice prevalece sem se anularem', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'c1',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 3.0,
        shape: 'shed',
        slopePercent: 30,
        dir: { x: 0, y: 1 },
        joinOthers: true,
        boundary: rect(0, 0, 6, 4),
      }),
    });
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'c2',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 3.0,
        shape: 'shed',
        slopePercent: 30,
        dir: { x: 0, y: 1 },
        joinOthers: true,
        boundary: rect(2, 0, 8, 4),
      }),
    });

    const joined = resolveRoofs(s.project, 'lv_0');
    expect(joined[0]!.planes.reduce((acc, pl) => acc + multiArea(pl.polygon), 0)).toBeCloseTo(24, 5);
    expect(joined[1]!.planes.reduce((acc, pl) => acc + multiArea(pl.polygon), 0)).toBeCloseTo(8, 5);
  });
});

describe('união de telhados — invariante também em TypeScript puro (sem kernel)', () => {
  it('projeto-bug e telhado rotacionado mantêm invariante sem faixas residuais', () => {
    desativarKernelExperimental();
    const proj = loadBugProject();
    const joined = resolveRoofs(proj, 'lv_0');
    const separate = resolveRoofs(withJoinOthers(proj, false), 'lv_0');
    const mainJ = joined.find((r) => r.roofId === 't_2599ed554y')!;
    const secJ = joined.find((r) => r.roofId === 't_528f658fen')!;
    const mainRef = separate.find((r) => r.roofId === 't_2599ed554y')!;
    const secRef = separate.find((r) => r.roofId === 't_528f658fen')!;
    expectNotBelow(secJ, mainRef);
    expectNotBelow(mainJ, secRef);
    expect(secJ.lines.filter((l) => l.kind === 'valley')).toHaveLength(2);
  });
});
