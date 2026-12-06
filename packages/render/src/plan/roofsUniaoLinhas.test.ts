import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ativarKernelExperimental,
  desativarKernelExperimental,
  dist,
  dot,
  mid,
  norm,
  pointInMulti,
  sub,
  type Vec2,
} from '@hestia/geom';
import { resolveRoofs, type RoofLine } from '@hestia/engine';
import { ProjectStore, createEmptyProject, makeRoof, type Project } from '@hestia/model';
import type { Viewport } from '../viewport.ts';
import { labelPoint } from './floors.ts';
import { roofFills, roofFootprint, roofOps } from './roofs.ts';
import { LIGHT, type StrokeOp } from './types.ts';
import { resolverZoom } from './zoomOps.ts';

function toArrayBuffer(dados: Uint8Array): ArrayBuffer {
  return dados.buffer.slice(dados.byteOffset, dados.byteOffset + dados.byteLength) as ArrayBuffer;
}

const BUG_PROJECT_PATH = join(homedir(), 'hestia-tools', 'uniao-telhados', 'projeto-bug.hestia.json');
const VIEW: Viewport = { cx: 4.8, cy: 5.9, zoom: 100, width: 800, height: 600 };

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

const P = (x: number, y: number): Vec2 => ({ x, y });
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];

function sameSegment(s: StrokeOp, a: Vec2, b: Vec2, tol = 1e-3): boolean {
  if (s.closed || s.pts.length !== 2) return false;
  const p0 = s.pts[0]!;
  const p1 = s.pts[1]!;
  return (dist(p0, a) < tol && dist(p1, b) < tol) || (dist(p0, b) < tol && dist(p1, a) < tol);
}

function lineLengthSum(lines: RoofLine[], kind: RoofLine['kind']): number {
  return lines.filter((l) => l.kind === kind).reduce((acc, l) => acc + dist(l.a, l.b), 0);
}

function gableTriangles(strokes: StrokeOp[]): StrokeOp[] {
  return strokes.filter((s) => s.closed && s.pts.length === 3 && s.color === LIGHT.ink);
}

describe('linhas, empenas e setas de inclinação na planta com telhados unidos (kernel Rust)', () => {
  beforeAll(async () => {
    const bytes = readFileSync(new URL('../../../geom/assets/geom_wasm.wasm', import.meta.url));
    const st = await ativarKernelExperimental({ bytes: toArrayBuffer(bytes) });
    expect(st.ativo).toBe(true);
  });

  afterAll(() => {
    desativarKernelExperimental();
  });

  it('motor: todas as linhas de espigão, cumeeira, rincão e empena sobreviventes são preservadas', () => {
    const proj = loadBugProject();
    const roofs = resolveRoofs(proj, 'lv_0');
    const main = roofs.find((r) => r.roofId === 't_2599ed554y')!;
    const sec = roofs.find((r) => r.roofId === 't_528f658fen')!;

    const mainHips = main.lines.filter((l) => l.kind === 'hip');
    expect(mainHips).toHaveLength(2);
    for (const h of mainHips) expect(dist(h.a, h.b)).toBeGreaterThan(5);

    const mainRidges = main.lines.filter((l) => l.kind === 'ridge');
    expect(mainRidges).toHaveLength(1);
    expect(dist(mainRidges[0]!.a, mainRidges[0]!.b)).toBeGreaterThan(3.4);

    expect(lineLengthSum(main.lines, 'gable')).toBeCloseTo(8.283146 - 0.858885, 2);
    expect(main.lines.filter((l) => l.kind === 'eave')).toHaveLength(4);

    const secRidges = sec.lines.filter((l) => l.kind === 'ridge');
    expect(secRidges).toHaveLength(1);
    expect(dist(secRidges[0]!.a, secRidges[0]!.b)).toBeGreaterThan(1.2);

    const secValleys = sec.lines.filter((l) => l.kind === 'valley');
    expect(secValleys).toHaveLength(2);

    expect(lineLengthSum(sec.lines, 'gable')).toBeCloseTo(6.463216 - 3.624959, 2);
    expect(sec.lines.some((l) => l.kind === 'gable' && Math.abs((l.a.x + l.b.x) / 2 - 5.907) < 0.05)).toBe(false);
  });

  it('projeção da cobertura: todas as arestas internas aparecem e não há triângulo de empena solto', () => {
    const proj = loadBugProject();
    const roofs = resolveRoofs(proj, 'lv_0');
    const out = resolverZoom(
      roofFills(proj, 'lv_0', LIGHT, false, 'medium', VIEW, {
        hidden: new Set(['t_2599ed554y', 't_528f658fen']),
        showProjection: true,
      }),
      VIEW.zoom,
    );

    const internas = roofs.flatMap((r) => r.lines.filter((l) => l.kind === 'hip' || l.kind === 'ridge' || l.kind === 'valley'));
    expect(internas).toHaveLength(6);
    for (const ln of internas) {
      expect(out.strokes.some((s) => sameSegment(s, ln.a, ln.b)), `${ln.kind} ausente`).toBe(true);
    }

    const tris = gableTriangles(out.strokes);
    expect(tris).toHaveLength(2);
    expect(tris.some((t) => Math.abs(t.pts[0]!.x - 5.907) < 0.2)).toBe(false);

    const combinedFoot = [...roofFootprint(roofs[0]!), ...roofFootprint(roofs[1]!)];
    for (const t of tris) {
      const tip = t.pts[1]!;
      expect(pointInMulti(tip, combinedFoot)).toBe(true);
    }
  });

  it('planta de cobertura: todas as 5 águas têm seta de inclinação no sentido certo, 5 percentuais, 2 cotas e 2 empenas', () => {
    const proj = loadBugProject();
    const roofs = resolveRoofs(proj, 'lv_0');
    const out = resolverZoom(roofOps(roofs, proj, LIGHT, false, 'medium', VIEW, { planMode: true }), VIEW.zoom);

    const arrowStrokes = out.strokes.filter((s) => s.color === LIGHT.roofSlope);
    expect(arrowStrokes).toHaveLength(10); // 5 setas × 2 traços (haste + ponta)

    const allPlanes = roofs.flatMap((r) => r.planes);
    expect(allPlanes).toHaveLength(5);
    for (const pl of allPlanes) {
      const at = labelPoint(pl.polygon)!;
      const expectedDown = { x: -pl.up.x, y: -pl.up.y };
      const matchingShaft = arrowStrokes.find((s) => {
        if (s.pts.length !== 2) return false;
        const m = mid(s.pts[0]!, s.pts[1]!);
        return dist(m, at) < 1e-4;
      });
      expect(matchingShaft, `seta ausente na água em (${at.x.toFixed(2)}, ${at.y.toFixed(2)})`).toBeDefined();
      const arrowDir = norm(sub(matchingShaft!.pts[1]!, matchingShaft!.pts[0]!));
      expect(dot(arrowDir, expectedDown)).toBeGreaterThan(0.999);
    }

    const pcts = out.labels.filter((l) => l.text.includes('%')).map((l) => l.text);
    expect(pcts.filter((t) => t === '80 %')).toHaveLength(3);
    expect(pcts.filter((t) => t === '30 %')).toHaveLength(2);

    const ridges = out.labels.filter((l) => l.text.startsWith('▲')).map((l) => l.text);
    expect(ridges).toHaveLength(2);
    expect(ridges).toContain('▲ +5,77');
    expect(ridges).toContain('▲ +3,43');

    const tris = gableTriangles(out.strokes);
    expect(tris).toHaveLength(2);
    expect(tris.some((t) => Math.abs(t.pts[0]!.x - 5.907) < 0.2)).toBe(false);
  });

  it('empena parcialmente cortada pela união: triângulos só nos trechos sobreviventes, nunca sobre o trecho cortado', () => {
    const s = new ProjectStore(createEmptyProject());
    // Telhado principal: beiral baixo (2,80 m), empena na borda inferior (y = 0, x = 0..10).
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'main',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 2.8,
        shape: 'edges',
        slopePercent: 30,
        dir: P(1, 0),
        edgeSlopes: [null, 30, 30, 30],
        joinOthers: true,
        boundary: rect(0, 0, 10, 6),
      }),
    });
    // Telhado secundário alto (4,50 m) corta exatamente o meio (x = 3..7) da empena inferior de main.
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'sec',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 4.5,
        shape: 'edges',
        slopePercent: 30,
        dir: P(1, 0),
        edgeSlopes: [30, 30, 30, 30],
        joinOthers: true,
        boundary: rect(3, -1, 7, 3),
      }),
    });
    const proj = s.project;
    const roofs = resolveRoofs(proj, 'lv_0');
    const out = resolverZoom(roofOps([roofs[0]!], proj, LIGHT, false, 'medium', VIEW, { planMode: true }), VIEW.zoom);
    const tris = gableTriangles(out.strokes);
    // Sobram dois trechos da empena inferior: [0, 3] (meio em x = 1,5) e [7, 10] (meio em x = 8,5).
    expect(tris).toHaveLength(2);
    const xs = tris.map((t) => (t.pts[0]!.x + t.pts[2]!.x) / 2).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(1.5, 2);
    expect(xs[1]).toBeCloseTo(8.5, 2);
  });

  it('telhado com arco unido a outro telhado: águas retas com beiral cortado no meio mantêm seta; facetas do arco continuam suprimidas', () => {
    const boundary = rect(0, 0, 8, 6);
    const s = new ProjectStore(createEmptyProject());
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'arcRoof',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 2.8,
        shape: 'edges',
        edgeSlopes: [30, 30, 30, 30],
        edgeOverhangs: [0, 0, 0, 0],
        edgeSag: [0, -1.5, 0, 0],
        joinOthers: true,
        boundary,
      }),
    });
    // Telhado alto corta o meio da borda reta inferior (y = 0, x = 2..6).
    s.exec({
      type: 'addRoof',
      roof: makeRoof({
        id: 'cutRoof',
        typeId: 'rt_ceramica',
        levelId: 'lv_0',
        heightOffset: 4.5,
        shape: 'hip',
        slopePercent: 40,
        joinOthers: true,
        boundary: rect(2, -1, 6, 2),
      }),
    });
    const proj = s.project;
    const roofs = resolveRoofs(proj, 'lv_0');
    const arcResolved = roofs.find((r) => r.roofId === 'arcRoof')!;
    const out = resolverZoom(roofOps([arcResolved], proj, LIGHT, false, 'medium', VIEW, { planMode: true }), VIEW.zoom);
    const arrowStrokes = out.strokes.filter((st) => st.color === LIGHT.roofSlope && st.pts.length === 2);

    // As águas correspondentes aos 3 beirais retos (inferior, superior, esquerdo) + 1 faceta central do arco = 4 setas.
    // Sem a correção, a água inferior (beiral y=0 cortado em x=2..6, cujo meio x=4 sumiu) perdia a seta e ficavam só 3.
    const bottomPlane = arcResolved.planes.find((pl) => pl.up.y > 0.99 && Math.abs(pl.up.x) < 0.01)!;
    const bottomAt = labelPoint(bottomPlane.polygon)!;
    expect(arrowStrokes.some((st) => dist(mid(st.pts[0]!, st.pts[1]!), bottomAt) < 1e-4)).toBe(true);
    expect(arrowStrokes).toHaveLength(4);
  });
});
