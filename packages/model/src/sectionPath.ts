import { add, dist, dot, mul, perp, sub, type Vec2 } from '@hestia/geom';

/** Comprimento mínimo de um trecho de linha de corte/elevação (m): abaixo disso os pontos coincidem. */
export const SECTION_MIN_LENGTH = 0.001;
/** Limite de vértices intermediários de uma linha de corte segmentada. */
export const SECTION_MAX_VERTICES = 64;
/** Folga (m) para reconhecer um salto removido ao arrastar a alça de volta para a linha. */
export const SECTION_JOG_REMOVE = 0.02;

/** Caminho completo da linha de corte: início, vértices intermediários e fim. */
export function sectionPathPoints(a: Vec2, b: Vec2, vertices?: readonly Vec2[]): Vec2[] {
  return [{ ...a }, ...(vertices ?? []).map((v) => ({ ...v })), { ...b }];
}

/** Comprimento total do caminho (soma dos trechos). */
export function sectionPathLengthPoints(points: readonly Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1]!, points[i]!);
  return total;
}

export function sectionPathLength(a: Vec2, b: Vec2, vertices?: readonly Vec2[]): number {
  return sectionPathLengthPoints(sectionPathPoints(a, b, vertices));
}

/** Salto ortogonal (degrau em U) reconhecido no caminho: quatro vértices intermediários e o trecho deslocado. */
export interface SectionJogInfo {
  /** Índice do primeiro dos quatro vértices intermediários em `vertices`. */
  vertexStart: number;
  /** Índice do trecho deslocado no caminho completo (a, vértices..., b). */
  offsetSegment: number;
  /** Pontas do trecho de base (onde o salto saiu e voltou para a linha). */
  baseStart: Vec2;
  baseEnd: Vec2;
  /** Direção da linha de base e do salto perpendicular (positivo para a esquerda da linha). */
  u: Vec2;
  n: Vec2;
  offset: number;
  /** Meio do trecho deslocado. */
  center: Vec2;
}

const cross2 = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;

function safeUnit(v: Vec2): Vec2 | null {
  const l = Math.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : null;
}

/** Saltos ortogonais reconhecidos nos vértices intermediários. */
export function sectionJogsOf(a: Vec2, b: Vec2, vertices?: readonly Vec2[]): SectionJogInfo[] {
  const path = sectionPathPoints(a, b, vertices);
  const out: SectionJogInfo[] = [];
  for (let k = 0; k + 5 < path.length; k++) {
    const p0 = path[k]!, p1 = path[k + 1]!, p2 = path[k + 2]!, p3 = path[k + 3]!, p4 = path[k + 4]!, p5 = path[k + 5]!;
    const u = safeUnit(sub(p1, p0)) ?? safeUnit(sub(p5, p4));
    if (!u) continue;
    const n = perp(u);
    const d12 = sub(p2, p1), d23 = sub(p3, p2), d34 = sub(p4, p3), d45 = sub(p5, p4);
    const u12 = safeUnit(d12), u23 = safeUnit(d23), u34 = safeUnit(d34), u45 = safeUnit(d45);
    if (!u12 || !u23 || !u34 || !u45) continue;
    // Base reta ao longo de u, trecho do meio paralelo a u; conectores perpendiculares e opostos.
    if (Math.abs(dot(u, u23)) < 1 - 1e-6 || Math.abs(dot(u, u45)) < 1 - 1e-6) continue;
    if (Math.abs(dot(u, u12)) > 1e-4 || Math.abs(dot(u, u34)) > 1e-4) continue;
    if (dot(u12, u34) > -1 + 1e-4) continue;
    if (Math.abs(cross2(sub(p4, p0), u)) > 1e-4) continue;
    const offset = dot(sub(p2, p1), n);
    if (Math.abs(offset) < SECTION_MIN_LENGTH) continue;
    out.push({
      vertexStart: k,
      offsetSegment: k + 2,
      baseStart: { ...p1 },
      baseEnd: { ...p4 },
      u,
      n,
      offset,
      center: mul(add(p2, p3), 0.5),
    });
    k += 4;
  }
  return out;
}

/** Insere um salto em U (quatro vértices ortogonais) no trecho `segmentIndex` do caminho, com o meio em `at`. */
export function insertSectionJog(
  a: Vec2,
  b: Vec2,
  vertices: readonly Vec2[] | undefined,
  segmentIndex: number,
  at: Vec2,
  gapOverride?: number,
): Vec2[] | null {
  const path = sectionPathPoints(a, b, vertices);
  if (segmentIndex < 0 || segmentIndex + 1 >= path.length) return null;
  const p = path[segmentIndex]!, q = path[segmentIndex + 1]!;
  const len = dist(p, q);
  if (len < 2 * SECTION_MIN_LENGTH) return null;
  const u = safeUnit(sub(q, p));
  if (!u) return null;
  const n = perp(u);
  const gap = Math.max(SECTION_MIN_LENGTH, Math.min(gapOverride ?? Math.min(0.5, len * 0.15), len * 0.25));
  const along = Math.max(gap, Math.min(len - gap, dot(sub(at, p), u)));
  const offset = dot(sub(at, p), n);
  const m = add(p, mul(u, along));
  const v1 = sub(m, mul(u, gap));
  const v2 = add(v1, mul(n, offset));
  const v3 = add(add(m, mul(u, gap)), mul(n, offset));
  const v4 = add(m, mul(u, gap));
  const out = (vertices ?? []).map((v) => ({ ...v }));
  out.splice(segmentIndex, 0, v1, v2, v3, v4);
  return out;
}

/** Atualiza o salto reconhecido em `vertexStart`: move o trecho deslocado ou o remove ao voltar à base. */
export function updateSectionJog(
  a: Vec2,
  b: Vec2,
  vertices: readonly Vec2[],
  vertexStart: number,
  at: Vec2,
): Vec2[] | null {
  const jog = sectionJogsOf(a, b, vertices).find((j) => j.vertexStart === vertexStart);
  if (!jog) return null;
  const offset = dot(sub(at, jog.baseStart), jog.n);
  const out = vertices.map((v) => ({ ...v }));
  if (Math.abs(offset) <= SECTION_JOG_REMOVE) {
    out.splice(vertexStart, 4);
    return out;
  }
  out[vertexStart + 1] = add(jog.baseStart, mul(jog.n, offset));
  out[vertexStart + 2] = add(jog.baseEnd, mul(jog.n, offset));
  return out;
}

/** Remove o último salto ortogonal reconhecido (ou o último vértice, se não houver salto). */
export function removeLastSectionJog(vertices: readonly Vec2[] | undefined): Vec2[] {
  const list = (vertices ?? []).map((v) => ({ ...v }));
  if (list.length === 0) return list;
  // O padrão de salto tem quatro vértices consecutivos; remove o último grupo que fecha um degrau.
  for (let i = list.length - 4; i >= 0; i--) {
    if (isJogGroup(list, i)) {
      list.splice(i, 4);
      return list;
    }
  }
  list.pop();
  return list;
}

function isJogGroup(list: readonly Vec2[], i: number): boolean {
  if (i + 3 >= list.length) return false;
  const p1 = list[i]!, p2 = list[i + 1]!, p3 = list[i + 2]!, p4 = list[i + 3]!;
  const u = safeUnit(sub(p4, p1));
  if (!u) return false;
  const n = perp(u);
  const d12 = sub(p2, p1), d23 = sub(p3, p2), d34 = sub(p4, p3);
  const u12 = safeUnit(d12), u23 = safeUnit(d23), u34 = safeUnit(d34);
  if (!u12 || !u23 || !u34) return false;
  return Math.abs(cross2(d12, n)) < 1e-4 && Math.abs(cross2(d34, n)) < 1e-4 && Math.abs(dot(u, u23)) > 1 - 1e-6 && dot(u12, u34) < -1 + 1e-4;
}
