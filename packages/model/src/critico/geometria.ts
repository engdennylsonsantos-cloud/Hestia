import { boxOf, convexHull, minAreaRect, pointInPolygon, polygonArea, type Polygon, type Ring, type Vec2 } from '@hestia/geom';

export const distancia = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

export function perimetroDoAnel(r: Ring): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) s += distancia(r[i]!, r[(i + 1) % r.length]!);
  return s;
}

/** Centroide do anel externo (fórmula do polígono); cai no centro da caixa se a área é nula. */
export function centroideDoAnel(r: Ring): Vec2 {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!;
    const q = r[(i + 1) % r.length]!;
    const k = p.x * q.y - q.x * p.y;
    a += k;
    cx += (p.x + q.x) * k;
    cy += (p.y + q.y) * k;
  }
  if (Math.abs(a) < 1e-9) {
    const b = boxOf(r);
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/** Ponto garantidamente dentro do polígono (o centroide, ou o ponto médio de uma varredura horizontal quando ele cai fora). */
export function pontoInterno(poly: Polygon): Vec2 {
  const c = centroideDoAnel(poly[0]!);
  if (pointInPolygon(c, poly)) return c;
  const b = boxOf(poly[0]!);
  for (let k = 1; k < 20; k++) {
    const y = b.minY + ((b.maxY - b.minY) * k) / 20;
    const xs: number[] = [];
    const r = poly[0]!;
    for (let i = 0; i < r.length; i++) {
      const p = r[i]!;
      const q = r[(i + 1) % r.length]!;
      if ((p.y <= y && q.y > y) || (q.y <= y && p.y > y)) xs.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const pt = { x: (xs[i]! + xs[i + 1]!) / 2, y };
      if (pointInPolygon(pt, poly)) return pt;
    }
  }
  return c;
}

export interface MedidasPoligono {
  area: number;
  perimetro: number;
  comprimento: number;
  largura: number;
  larguraUtil: number;
  proporcao: number;
}

/**
 * Medidas do ambiente. Área líquida (com furos). Retângulo mínimo orientado dá comprimento e largura; a largura útil é a
 * menor entre a largura do retângulo mínimo e a do retângulo equivalente (mesma área e perímetro do anel externo), que
 * acompanha o braço estreito de ambientes em L ou T.
 */
export function medirPoligono(poly: Polygon): MedidasPoligono {
  const outer = poly[0]!;
  const area = polygonArea(poly);
  const perimetro = perimetroDoAnel(outer);
  const rect = minAreaRect(outer);
  const l1 = distancia(rect[0]!, rect[1]!);
  const l2 = distancia(rect[1]!, rect[2]!);
  const comprimento = Math.max(l1, l2);
  const largura = Math.min(l1, l2);
  const areaExterna = Math.abs(polygonArea([outer]));
  const disc = (perimetro * perimetro) / 4 - 4 * areaExterna;
  const equivalente = disc >= 0 ? (perimetro / 2 - Math.sqrt(disc)) / 2 : largura;
  const larguraUtil = Math.max(0, Math.min(largura, equivalente > 0 ? equivalente : largura));
  return { area, perimetro, comprimento, largura, larguraUtil, proporcao: largura > 1e-6 ? comprimento / largura : Infinity };
}

/** Extensão e separação das divisas paralelas de dois anéis (≤ `maxSep`): usado para adjacência por parede e divisa aberta. */
export function divisaComum(a: Ring, b: Ring, maxSep: number): { compartilhado: number; separacao: number } | null {
  let total = 0;
  let sepSoma = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!;
    const q = a[(i + 1) % a.length]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const L = Math.hypot(dx, dy);
    if (L < 0.05) continue;
    const ux = dx / L;
    const uy = dy / L;
    for (let j = 0; j < b.length; j++) {
      const r = b[j]!;
      const s = b[(j + 1) % b.length]!;
      const ex = s.x - r.x;
      const ey = s.y - r.y;
      const M = Math.hypot(ex, ey);
      if (M < 0.05) continue;
      // Paralelas (e de sentido oposto, por ser anel anti-horário vizinho): |sen| pequeno.
      const sen = Math.abs(ux * (ey / M) - uy * (ex / M));
      if (sen > 0.02) continue;
      const sep = Math.abs((r.x - p.x) * -uy + (r.y - p.y) * ux);
      if (sep > maxSep) continue;
      const t0 = (r.x - p.x) * ux + (r.y - p.y) * uy;
      const t1 = (s.x - p.x) * ux + (s.y - p.y) * uy;
      const lo = Math.max(0, Math.min(t0, t1));
      const hi = Math.min(L, Math.max(t0, t1));
      if (hi - lo > 0.05) {
        total += hi - lo;
        sepSoma += (hi - lo) * sep;
      }
    }
  }
  return total > 0.1 ? { compartilhado: total, separacao: sepSoma / total } : null;
}

export { convexHull };

/** Retângulo girado (cantos anti-horários) a partir da caixa local, pose e espelhamento. */
export function retanguloNoMundo(
  pose: { x: number; y: number; rotation: number; mirrored: boolean },
  min: [number, number],
  max: [number, number],
): [Vec2, Vec2, Vec2, Vec2] {
  const cos = Math.cos(pose.rotation);
  const sen = Math.sin(pose.rotation);
  const pt = (x: number, y: number): Vec2 => {
    const lx = pose.mirrored ? -x : x;
    return { x: pose.x + lx * cos - y * sen, y: pose.y + lx * sen + y * cos };
  };
  return [pt(min[0], min[1]), pt(max[0], min[1]), pt(max[0], max[1]), pt(min[0], max[1])];
}

export const centroDoRetangulo = (r: readonly Vec2[]): Vec2 => ({
  x: r.reduce((s, p) => s + p.x, 0) / r.length,
  y: r.reduce((s, p) => s + p.y, 0) / r.length,
});
