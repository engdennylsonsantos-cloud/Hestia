import { dist, type MultiPolygon, type Polygon, type Ring, type Vec2 } from '@hestia/geom';
import type { SectionBeyond, SectionLevelPart, SectionOpening } from './section.ts';
import type { SectionLine } from './sectionGeom.ts';
import type { SectionMembrane } from './sectionMembrane.ts';
import type { RoofEdgeCandidate } from './sectionRoofs.ts';
import type { SectionSnapRing } from './sectionSnapRings.ts';

/** Um trecho reto do caminho de corte, com o deslocamento dele no eixo acumulado da vista. */
export interface SegmentoDoCorte {
  line: SectionLine;
  offset: number;
  length: number;
}

/** Caminho da linha: início, vértices intermediários e fim. */
export function pontosDaLinhaDeCorte(line: SectionLine): Vec2[] {
  return [{ ...line.a }, ...(line.vertices ?? []).map((v) => ({ ...v })), { ...line.b }];
}

/** Comprimento total do caminho de corte (soma dos trechos). */
export function comprimentoDaLinhaDeCorte(line: SectionLine): number {
  const pts = pontosDaLinhaDeCorte(line);
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1]!, pts[i]!);
  return total;
}

/** Trechos retos do caminho, cada um com seu plano (a, b) e o offset do eixo x da vista. */
export function segmentosDoCorte(line: SectionLine): SegmentoDoCorte[] {
  const pts = pontosDaLinhaDeCorte(line);
  const out: SegmentoDoCorte[] = [];
  let offset = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const length = dist(a, b);
    if (length < 1e-9) continue;
    out.push({ line: { a: { ...a }, b: { ...b }, depth: line.depth }, offset, length });
    offset += length;
  }
  if (out.length === 0) out.push({ line: { a: { ...line.a }, b: { ...line.b }, depth: line.depth }, offset: 0, length: 0 });
  return out;
}

export function parteDeCorteVazia(): SectionLevelPart {
  return { cuts: [], beyond: [], openings: [], membranes: [], snapRings: [], roofEdges: [], zMin: Infinity, zMax: -Infinity };
}

const movePoint = (p: Vec2, dx: number): Vec2 => ({ x: p.x + dx, y: p.y });
const moveRing = (ring: Ring, dx: number): Ring => ring.map((p) => movePoint(p, dx));
const movePolygon = (poly: Polygon, dx: number): Polygon => poly.map((ring) => moveRing(ring, dx));
const moveMulti = (m: MultiPolygon, dx: number): MultiPolygon => m.map((poly) => poly.map((ring) => moveRing(ring, dx)));

function moveOpenings(list: SectionOpening[], dx: number): SectionOpening[] {
  return list.map((o) => ({
    ...o,
    t0: o.t0 + dx,
    t1: o.t1 + dx,
    polygons: moveMulti(o.polygons, dx),
    ...(o.contorno
      ? {
          contorno: {
            aneis: o.contorno.aneis.map((ring) =>
              ring.map((s) => ({ ...s, a: movePoint(s.a, dx), b: movePoint(s.b, dx) })),
            ),
          },
        }
      : {}),
  }));
}

function moveBeyond(b: SectionBeyond, dx: number): SectionBeyond {
  return {
    ...b,
    polygons: moveMulti(b.polygons, dx),
    ...(b.depthPlane ? { depthPlane: { ...b.depthPlane, c: b.depthPlane.c - b.depthPlane.a * dx } } : {}),
  };
}

function moveMembranes(list: SectionMembrane[], dx: number): SectionMembrane[] {
  return list.map((m) => ({ ...m, pts: [movePoint(m.pts[0], dx), movePoint(m.pts[1], dx)] as [Vec2, Vec2] }));
}

function moveSnapRings(list: SectionSnapRing[], dx: number): SectionSnapRing[] {
  return list.map((s) => ({ ...s, ring: moveRing(s.ring, dx) }));
}

function moveRoofEdges(list: RoofEdgeCandidate[], dx: number): RoofEdgeCandidate[] {
  return list.map((e) => ({ ...e, a: movePoint(e.a, dx), b: movePoint(e.b, dx) }));
}

/** Soma ao acumulado `dst` uma parte de corte local deslocada por `dx` no eixo t da vista. */
export function anexarParteDeslocada(dst: SectionLevelPart, src: SectionLevelPart, dx: number): void {
  for (const c of src.cuts) dst.cuts.push({ ...c, polygon: movePolygon(c.polygon, dx) });
  for (const b of src.beyond) dst.beyond.push(moveBeyond(b, dx));
  dst.openings.push(...moveOpenings(src.openings, dx));
  dst.membranes.push(...moveMembranes(src.membranes, dx));
  dst.snapRings.push(...moveSnapRings(src.snapRings, dx));
  if (src.roofEdges) dst.roofEdges!.push(...moveRoofEdges(src.roofEdges, dx));
  dst.zMin = Math.min(dst.zMin, src.zMin);
  dst.zMax = Math.max(dst.zMax, src.zMax);
}
