import {
  difference,
  dist,
  dot,
  intersection,
  mid,
  multiArea,
  orientedRect,
  pointInMulti,
  pointInRing,
  ringArea,
  union,
  type MultiPolygon,
  type Polygon,
  type Ring,
  type Vec2,
} from '@hestia/geom';
import { boundaryDistance, clipHalfPlane, collinearOverlaps, isConvexRing, WATER_MIN_AREA } from './roofGeom.ts';
import { sharedKind } from './roofLines.ts';
import type { ResolvedRoofPlane, RoofLine } from './roofs.ts';

/**
 * Telhado durante a resolução de um nível: águas (sem furos), flag de junção e área em planta cortada pela junção.
 * `joinedArea` sai da planta e do volume do telhado; a camada continua com a espessura dele.
 */
export interface JoinItem {
  joinOthers: boolean;
  planes: ResolvedRoofPlane[];
  joinedArea: number;
}

/** Tolerância (m) para colinearidade de divisas em `creases` após quantização de 1 µm no kernel. */
const CREASE_TOL = 2e-6;
/** Tolerância (m) na classificação de vértices contra a reta de corte `c + n·p = 0`. */
const LINE_EPS = 1e-12;

/** Maior coordenada (em módulo) dos polígonos, para dimensionar o semiplano de fallback. */
function extentOf(planes: ResolvedRoofPlane[]): number {
  let m = 0;
  for (const pl of planes) for (const poly of pl.polygon) for (const ring of poly) for (const p of ring) m = Math.max(m, Math.abs(p.x), Math.abs(p.y));
  return m;
}

/** Caixa envolvente de um multipolígono; `null` se vazio. */
function bboxOf(m: MultiPolygon): [number, number, number, number] | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const poly of m) {
    for (const ring of poly) {
      for (const p of ring) {
        if (p.x < x0) x0 = p.x;
        if (p.y < y0) y0 = p.y;
        if (p.x > x1) x1 = p.x;
        if (p.y > y1) y1 = p.y;
      }
    }
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : null;
}

/** Teste rápido de sobreposição de caixas envolventes (com folga de 1e-5 m). */
function bboxesOverlap(a: MultiPolygon, b: MultiPolygon): boolean {
  const ba = bboxOf(a);
  const bb = bboxOf(b);
  if (!ba || !bb) return false;
  const pad = 1e-5;
  return ba[2] + pad >= bb[0] && bb[2] + pad >= ba[0] && ba[3] + pad >= bb[1] && bb[3] + pad >= ba[1];
}

/** Semiplano {p : C + G·p ≥ 0} como quadrado grande o bastante para cobrir `scale` (fallback defensivo). */
function aboveHalfPlane(G: Vec2, C: number, scale: number): MultiPolygon {
  const g2 = G.x * G.x + G.y * G.y;
  if (g2 < 1e-24) return C >= 0 ? [[orientedRect(0, 0, 1, 0, 2 * scale + 10, 2 * scale + 10)]] : [];
  const g = Math.sqrt(g2);
  const nu = { x: G.x / g, y: G.y / g };
  const p0 = { x: (-C * G.x) / g2, y: (-C * G.y) / g2 };
  const big = 2 * (scale + Math.hypot(p0.x, p0.y)) + 10;
  return [[orientedRect(p0.x + nu.x * big, p0.y + nu.y * big, -nu.y, nu.x, big, big)]];
}

/**
 * Recorte exato em ponto flutuante de um polígono (externo anti-horário + furos horários) pelo semiplano unitário
 * {p : c + nx·x + ny·y ≥ 0}. Evita passar a água inteira por um retângulo gigante quantizado antes de subtrair.
 */
function clipPolygonHalfPlane(poly: Polygon, nx: number, ny: number, c: number, fallback: () => MultiPolygon): Polygon[] {
  const rawOuter = poly[0];
  if (!rawOuter || rawOuter.length < 3) return [];
  const outer = ringArea(rawOuter) < 0 ? [...rawOuter].reverse() : rawOuter;
  const f = (p: Vec2): number => c + nx * p.x + ny * p.y;

  let minF = Infinity;
  let maxF = -Infinity;
  for (const v of outer) {
    const d = f(v);
    if (d < minF) minF = d;
    if (d > maxF) maxF = d;
  }
  if (maxF <= LINE_EPS) return [];
  if (minF >= -LINE_EPS) return [poly];
  if (poly.length === 1 && isConvexRing(outer)) {
    const clipped = clipHalfPlane(outer, -nx, -ny, c);
    return clipped.length >= 3 && Math.abs(ringArea(clipped)) > WATER_MIN_AREA ? [[clipped]] : [];
  }

  // Tangente t = (ny, -nx) de modo que a normal n = (nx, ny) aponte para a esquerda de +t.
  const tx = ny;
  const ty = -nx;
  const uOf = (p: Vec2): number => p.x * tx + p.y * ty;
  const slopeOf = (from: Vec2, to: Vec2): number => {
    const wx = to.x - from.x;
    const wy = to.y - from.y;
    const wn = wx * nx + wy * ny;
    return wn > 1e-15 ? (wx * tx + wy * ty) / wn : 0;
  };

  interface Chain {
    pts: Vec2[];
    entryU: number;
    entrySlope: number;
    exitU: number;
    exitSlope: number;
  }
  const chains: Chain[] = [];
  const closedOuters: Ring[] = [];
  const closedHoles: Ring[] = [];

  for (let ri = 0; ri < poly.length; ri++) {
    const raw = poly[ri]!;
    if (raw.length < 3) continue;
    const area = ringArea(raw);
    const ring = (ri === 0 ? area < 0 : area > 0) ? [...raw].reverse() : raw;
    const vals = ring.map(f);
    if (!vals.some((v) => v > LINE_EPS)) continue;
    if (!vals.some((v) => v <= LINE_EPS)) {
      if (ri === 0) closedOuters.push(ring);
      else closedHoles.push(ring);
      continue;
    }

    const n = ring.length;
    const start = vals.findIndex((v) => v <= LINE_EPS);
    let i = 0;
    while (i < n) {
      const idx = (start + i) % n;
      const nxt = (start + i + 1) % n;
      if (vals[idx]! <= LINE_EPS && vals[nxt]! > LINE_EPS) {
        const a = ring[idx]!;
        const b = ring[nxt]!;
        const fa = vals[idx]!;
        const fb = vals[nxt]!;
        const entryPt: Vec2 =
          Math.abs(fa) <= LINE_EPS ? a : { x: a.x + (b.x - a.x) * (-fa / (fb - fa)), y: a.y + (b.y - a.y) * (-fa / (fb - fa)) };
        const entrySlope = slopeOf(entryPt, b);
        const pts: Vec2[] = [entryPt];
        let k = i + 1;
        while (k < n && vals[(start + k) % n]! > LINE_EPS) {
          pts.push(ring[(start + k) % n]!);
          k++;
        }
        const prevPt = ring[(start + k - 1) % n]!;
        const outPt = ring[(start + k) % n]!;
        const fp = vals[(start + k - 1) % n]!;
        const fo = vals[(start + k) % n]!;
        const exitPt: Vec2 =
          Math.abs(fo) <= LINE_EPS ? outPt : { x: prevPt.x + (outPt.x - prevPt.x) * (fp / (fp - fo)), y: prevPt.y + (outPt.y - prevPt.y) * (fp / (fp - fo)) };
        const exitSlope = slopeOf(exitPt, prevPt);
        pts.push(exitPt);
        chains.push({ pts, entryU: uOf(entryPt), entrySlope, exitU: uOf(exitPt), exitSlope });
        i = k;
      } else {
        i++;
      }
    }
  }

  if (chains.length > 0) {
    interface Event {
      kind: 'exit' | 'entry';
      ci: number;
      u: number;
      slope: number;
    }
    const evs: Event[] = [];
    chains.forEach((ch, ci) => {
      evs.push({ kind: 'exit', ci, u: ch.exitU, slope: ch.exitSlope });
      evs.push({ kind: 'entry', ci, u: ch.entryU, slope: ch.entrySlope });
    });
    evs.sort((a, b) => (Math.abs(a.u - b.u) > LINE_EPS ? a.u - b.u : a.slope - b.slope));

    const nextChain = new Map<number, number>();
    for (let k = 0; k + 1 < evs.length; k += 2) {
      const ex = evs[k]!;
      const en = evs[k + 1]!;
      if (ex.kind !== 'exit' || en.kind !== 'entry') return fallback();
      nextChain.set(ex.ci, en.ci);
    }

    const visited = new Set<number>();
    for (let ci = 0; ci < chains.length; ci++) {
      if (visited.has(ci)) continue;
      const loop: Vec2[] = [];
      let cur: number | undefined = ci;
      while (cur !== undefined && !visited.has(cur)) {
        visited.add(cur);
        loop.push(...chains[cur]!.pts);
        cur = nextChain.get(cur);
      }
      if (cur !== ci) return fallback();
      if (loop.length >= 3) {
        const a = ringArea(loop);
        if (a > WATER_MIN_AREA) closedOuters.push(loop);
        else if (a < -WATER_MIN_AREA) closedHoles.push(loop);
      }
    }
  }

  const out: Polygon[] = closedOuters.map((r) => [r]);
  for (const h of closedHoles) {
    const testPt = h[0]!;
    let best = -1;
    let bestArea = Infinity;
    for (let oi = 0; oi < out.length; oi++) {
      const or = out[oi]![0]!;
      if (pointInRing(testPt, or)) {
        const a = Math.abs(ringArea(or));
        if (a < bestArea) {
          bestArea = a;
          best = oi;
        }
      }
    }
    if (best >= 0) out[best]!.push(h);
  }
  return out;
}

/** Recorte exato de um multipolígono pelo semiplano {p : C + G·p ≥ 0}. */
function clipMultiHalfPlane(m: MultiPolygon, G: Vec2, C: number, scale: number): MultiPolygon {
  const g2 = G.x * G.x + G.y * G.y;
  if (g2 < 1e-24) return C >= 0 ? m : [];
  const g = Math.sqrt(g2);
  const nx = G.x / g;
  const ny = G.y / g;
  const c = C / g;
  const out: MultiPolygon = [];
  for (const poly of m) {
    out.push(...clipPolygonHalfPlane(poly, nx, ny, c, () => intersection([poly], aboveHalfPlane(G, C, scale))));
  }
  return out;
}

/** Divisas entre as águas finais de dois telhados unidos: só dentro da região que foi cortada (a divisa do corte). */
function creases(A: ResolvedRoofPlane[], B: ResolvedRoofPlane[], region: MultiPolygon): RoofLine[] {
  const out: RoofLine[] = [];
  for (const a of A) {
    for (const b of B) {
      for (const [p, q] of collinearOverlaps(a.polygon, b.polygon, CREASE_TOL)) {
        if (dist(p, q) < 1e-7) continue;
        const m = mid(p, q);
        if (!pointInMulti(m, region) || boundaryDistance(region, m) <= 1e-6) continue;
        const kind = sharedKind(a, b, p, q);
        if (kind) out.push({ kind, a: p, b: q });
      }
    }
  }
  return out;
}

/**
 * Junção de telhados do mesmo nível (decisão 0008, item 10; Revit: Join Roof). Dois telhados se unem quando os dois têm
 * `joinOthers`. Onde as águas se sobrepõem, vale a maior cota: cada par corta o outro onde é mais baixo. Os recortes de
 * cada água são coletados sobre as águas originais e aplicados numa única diferença por água, evitando faixas residuais
 * por requantização entre operações encadeadas. Muda `items` (planes e joinedArea). Devolve, por telhado, as linhas das
 * divisas que ele recebe: cada divisa vai para o telhado de maior índice (o que se une ao outro).
 */
export function joinRoofs(items: JoinItem[]): RoofLine[][] {
  const scale = items.reduce((m, it) => Math.max(m, extentOf(it.planes)), 0);
  const cuts: MultiPolygon[][][] = items.map((it) => it.planes.map(() => []));
  const pairs: Array<{ i: number; j: number; region: MultiPolygon }> = [];

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const A = items[i]!;
      const B = items[j]!;
      if (!A.joinOthers || !B.joinOthers) continue;
      let region: MultiPolygon = [];
      for (let x = 0; x < A.planes.length; x++) {
        for (let y = 0; y < B.planes.length; y++) {
          const a = A.planes[x]!;
          const b = B.planes[y]!;
          if (!bboxesOverlap(a.polygon, b.polygon)) continue;
          const reg = intersection(a.polygon, b.polygon);
          if (multiArea(reg) <= WATER_MIN_AREA) continue;
          region = union(region, reg);

          const sa = a.percent / 100;
          const sb = b.percent / 100;
          // z_a(p) = z0_a − s_a·(o_a·u_a) + s_a·(u_a·p), e o análogo para B: f(p) = C + G·p.
          const G = { x: sa * a.up.x - sb * b.up.x, y: sa * a.up.y - sb * b.up.y };
          const C = a.z0 - sa * dot(a.origin, a.up) - (b.z0 - sb * dot(b.origin, b.up));

          let aHigh: MultiPolygon;
          let bLow: MultiPolygon;
          if (G.x * G.x + G.y * G.y < 1e-24) {
            // Planos paralelos/coplanares: se C ≥ 0, o telhado de menor índice prevalece sem anulação mútua.
            aHigh = C >= 0 ? a.polygon : [];
            bLow = C >= 0 ? [] : b.polygon;
          } else {
            aHigh = clipMultiHalfPlane(a.polygon, G, C, scale);
            bLow = clipMultiHalfPlane(b.polygon, { x: -G.x, y: -G.y }, -C, scale);
          }

          if (bLow.length > 0 && bboxesOverlap(a.polygon, bLow) && multiArea(bLow) > WATER_MIN_AREA) {
            cuts[i]![x]!.push(bLow);
          }
          if (aHigh.length > 0 && bboxesOverlap(b.polygon, aHigh) && multiArea(aHigh) > WATER_MIN_AREA) {
            cuts[j]![y]!.push(aHigh);
          }
        }
      }
      if (multiArea(region) > WATER_MIN_AREA) pairs.push({ i, j, region });
    }
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    for (let x = 0; x < it.planes.length; x++) {
      const planeCuts = cuts[i]![x]!;
      if (planeCuts.length === 0) continue;
      const pl = it.planes[x]!;
      const before = multiArea(pl.polygon);
      const cut = difference(pl.polygon, ...planeCuts);
      it.joinedArea += Math.max(0, before - multiArea(cut));
      it.planes[x] = { ...pl, polygon: cut };
    }
    it.planes = it.planes.filter((pl) => multiArea(pl.polygon) > WATER_MIN_AREA);
  }

  const extra: RoofLine[][] = items.map(() => []);
  for (const { i, j, region } of pairs) extra[j]!.push(...creases(items[i]!.planes, items[j]!.planes, region));
  return extra;
}
