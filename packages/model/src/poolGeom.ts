import { difference, intersection, union, type MultiPolygon, type Vec2 } from '@hestia/geom';
import { poolOutline, poolParamsOf, poolPolygon, poolTypeOf, poolWaterPolygon, poolWaterRing, poolInternalsOf } from './pool.ts';
import type { Pool, PoolInternal, PoolSide, PoolType } from './poolTypes.ts';
import { levelElevation } from './queries.ts';
import { isPool, type Id, type Project } from './types.ts';

/**
 * Geometria derivada da piscina (planta, 3D e corte usam a mesma): referencial local, posição dos elementos internos,
 * borda infinita com calha, spa encostado e cotas. Tudo em metros; o referencial local tem x = largura, y = comprimento,
 * antes da rotação (esquerda x−, direita x+, perto y−, longe y+).
 */

export interface PoolBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface PoolFrame {
  center: Vec2;
  rotation: number;
  toWorld: (v: Vec2) => Vec2;
  toLocal: (v: Vec2) => Vec2;
  /** Caixa do contorno externo no referencial local. */
  outer: PoolBox;
  /** Caixa da água (contorno recuado pela borda) no referencial local. */
  water: PoolBox;
}

const SIDES: readonly PoolSide[] = ['left', 'right', 'near', 'far'];
export const POOL_SIDES = SIDES;

/** Lado oposto (o spa encostado olha para o lado oposto ao do lado da piscina em que está). */
export const poolOppositeSide = (s: PoolSide): PoolSide => (s === 'left' ? 'right' : s === 'right' ? 'left' : s === 'near' ? 'far' : 'near');

const horizontal = (s: PoolSide): boolean => s === 'near' || s === 'far';

const boxOfLocal = (pts: readonly Vec2[]): PoolBox => {
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const p of pts) {
    b.x0 = Math.min(b.x0, p.x);
    b.x1 = Math.max(b.x1, p.x);
    b.y0 = Math.min(b.y0, p.y);
    b.y1 = Math.max(b.y1, p.y);
  }
  return b;
};

/** Referencial local da piscina; null quando o contorno é degenerado. */
export function poolFrame(pool: Pool, type: PoolType): PoolFrame | null {
  const outline = poolOutline(pool, type);
  if (outline.length < 3) return null;
  let center: Vec2;
  let rotation = 0;
  if (pool.shape === 'free') {
    const b = boxOfLocal(outline);
    center = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  } else {
    const q = poolParamsOf(pool, type);
    center = q.center;
    rotation = q.rotation;
  }
  const co = Math.cos(rotation);
  const si = Math.sin(rotation);
  const toWorld = (v: Vec2): Vec2 => ({ x: center.x + v.x * co - v.y * si, y: center.y + v.x * si + v.y * co });
  const toLocal = (v: Vec2): Vec2 => {
    const x = v.x - center.x;
    const y = v.y - center.y;
    return { x: x * co + y * si, y: -x * si + y * co };
  };
  const outer = boxOfLocal(outline.map(toLocal));
  const ring = poolWaterRing(pool, type);
  const water = ring.length >= 3 ? boxOfLocal(ring.map(toLocal)) : outer;
  return { center, rotation, toWorld, toLocal, outer, water };
}

/** Retângulo do referencial local como anel do mundo (anti-horário). */
export function poolLocalRect(f: PoolFrame, x0: number, x1: number, y0: number, y1: number): Vec2[] {
  return [f.toWorld({ x: x0, y: y0 }), f.toWorld({ x: x1, y: y0 }), f.toWorld({ x: x1, y: y1 }), f.toWorld({ x: x0, y: y1 })];
}

const ringPoly = (r: Vec2[]): MultiPolygon => [[r]];

/** Extremos (a, b) da face do lado `side` na caixa, no referencial local. */
export function poolSideSpan(box: PoolBox, side: PoolSide): { a: Vec2; b: Vec2 } {
  if (side === 'near') return { a: { x: box.x0, y: box.y0 }, b: { x: box.x1, y: box.y0 } };
  if (side === 'far') return { a: { x: box.x0, y: box.y1 }, b: { x: box.x1, y: box.y1 } };
  if (side === 'left') return { a: { x: box.x0, y: box.y0 }, b: { x: box.x0, y: box.y1 } };
  return { a: { x: box.x1, y: box.y0 }, b: { x: box.x1, y: box.y1 } };
}

/**
 * Faixa entre duas caixas no lado `side`: do lado da caixa `inner` ao lado da caixa `outer`, no vão do lado de `inner`.
 * Serve para a borda (entre a água e o contorno) e para as paredes de cada lado.
 */
export function poolSideStrip(f: PoolFrame, inner: PoolBox, outer: PoolBox, side: PoolSide): Vec2[] {
  if (side === 'near') return poolLocalRect(f, inner.x0, inner.x1, outer.y0, inner.y0);
  if (side === 'far') return poolLocalRect(f, inner.x0, inner.x1, inner.y1, outer.y1);
  if (side === 'left') return poolLocalRect(f, outer.x0, inner.x0, inner.y0, inner.y1);
  return poolLocalRect(f, inner.x1, outer.x1, inner.y0, inner.y1);
}

/** Parâmetros efetivos da calha: largura e queda do fundo abaixo da água (m). */
export const poolTroughOf = (pool: Pool): { width: number; drop: number } => ({
  width: Math.max(0.1, pool.trough?.width ?? 0.3),
  drop: Math.max(0.05, pool.trough?.drop ?? 0.3),
});

/** Lados infinitos válidos (sem repetição). */
export const poolInfiniteSides = (pool: Pool): PoolSide[] => [...new Set((pool.infiniteSides ?? []).filter((s) => SIDES.includes(s)))];

/**
 * Superfície da água: o contorno recuado pela borda e, nos lados infinitos, estendida até o contorno externo (a água
 * passa por cima da mureta e não há borda nesse lado).
 */
export function poolWaterSurface(pool: Pool, type: PoolType): MultiPolygon {
  const base = poolWaterPolygon(pool, type);
  const sides = poolInfiniteSides(pool);
  if (sides.length === 0 || base.length === 0) return base;
  const f = poolFrame(pool, type);
  if (!f) return base;
  const outline = poolPolygon(pool, type);
  const strips = sides.map((s) => intersection(outline, ringPoly(poolSideStrip(f, f.water, f.outer, s))));
  return union(base, ...strips);
}

/** Borda (coping) em planta: o contorno externo menos a superfície da água. */
export const poolEdgePolygon = (pool: Pool, type: PoolType): MultiPolygon => difference(poolPolygon(pool, type), poolWaterSurface(pool, type));

/** Cotas absolutas da piscina (m): nível, topo da borda, água, fundo do revestimento e fundo da caixa. */
export interface PoolLevels {
  levelZ: number;
  edgeTop: number;
  waterTop: number;
  /** Superfície do fundo (topo do revestimento), na parte mais funda. */
  bottom: number;
  /** Fundo da caixa (face inferior do fundo com espessura). */
  floorBottom: number;
}

export function poolLevels(p: Project, pool: Pool, type: PoolType): PoolLevels {
  const levelZ = levelElevation(p, pool.levelId);
  const edgeTop = levelZ + (pool.topOffset ?? 0);
  const bottom = edgeTop - type.depth;
  return { levelZ, edgeTop, waterTop: edgeTop - type.waterDrop, bottom, floorBottom: bottom - type.boxThickness };
}

/** Lado padrão de cada elemento interno quando o usuário não escolheu. */
export const POOL_INTERNAL_DEFAULT_SIDE: Record<PoolInternal['kind'], PoolSide> = { steps: 'near', beach: 'far', bench: 'left', slope: 'near' };

export interface PoolInternalGeom {
  internal: PoolInternal;
  side: PoolSide;
  /** Largura ao longo do lado e comprimento para dentro, já limitados à água (m). */
  width: number;
  length: number;
  /** Centro da faixa no eixo do lado, no referencial local (m). */
  spanCenter: number;
  /** Quantidade de degraus (só `steps`). */
  count: number;
  /** Profundidade do piso de cada degrau (m, só `steps`). */
  tread: number;
  /** Retângulo da pegada no mundo, sem recorte pela forma. */
  rect: Vec2[];
  /** Pegada recortada pela superfície da água (forma curva ou em L). */
  footprint: MultiPolygon;
  /** Distância até a parede do lado de um ponto do mundo (m). */
  fromWall: (v: Vec2) => number;
  /** Retângulo do mundo entre as distâncias s0 e s1 da parede, na mesma largura. */
  slice: (s0: number, s1: number) => Vec2[];
  /** Maior distância possível da parede dentro da água (m). */
  reach: number;
}

/** Posição de um elemento interno: lado, deslocamento, largura e comprimento (com padrões e limites pela água). */
export function poolInternalGeom(f: PoolFrame, water: MultiPolygon, internal: PoolInternal): PoolInternalGeom {
  const side = internal.side && SIDES.includes(internal.side) ? internal.side : POOL_INTERNAL_DEFAULT_SIDE[internal.kind];
  const W = f.water;
  const h = horizontal(side);
  const spanLen = h ? W.x1 - W.x0 : W.y1 - W.y0;
  const reach = h ? W.y1 - W.y0 : W.x1 - W.x0;
  const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
  const count = Math.max(1, Math.round(internal.steps ?? 3));
  const tread = Math.max(0.1, internal.length ?? 0.3);
  let width: number;
  let length: number;
  switch (internal.kind) {
    case 'steps':
      width = clamp(internal.width ?? 1.5, 0.3, spanLen);
      length = Math.min(reach, count * tread);
      break;
    case 'beach':
      width = clamp(internal.width ?? 3, 0.3, spanLen);
      length = clamp(internal.length ?? 1.2, 0.1, reach);
      break;
    case 'bench':
      width = clamp(internal.width ?? 1.8, 0.3, spanLen);
      length = clamp(internal.length ?? 0.45, 0.1, reach);
      break;
    case 'slope':
      width = spanLen;
      length = clamp(internal.length ?? reach, 0.3, reach);
      break;
  }
  const maxOff = Math.max(0, (spanLen - width) / 2);
  const off = clamp(internal.offset ?? 0, -maxOff, maxOff);
  const spanCenter = (h ? (W.x0 + W.x1) / 2 : (W.y0 + W.y1) / 2) + off;
  const slice = (s0: number, s1: number): Vec2[] => {
    const a = spanCenter - width / 2;
    const b = spanCenter + width / 2;
    if (side === 'near') return poolLocalRect(f, a, b, W.y0 + s0, W.y0 + s1);
    if (side === 'far') return poolLocalRect(f, a, b, W.y1 - s1, W.y1 - s0);
    if (side === 'left') return poolLocalRect(f, W.x0 + s0, W.x0 + s1, a, b);
    return poolLocalRect(f, W.x1 - s1, W.x1 - s0, a, b);
  };
  const fromWall = (v: Vec2): number => {
    const l = f.toLocal(v);
    return side === 'near' ? l.y - W.y0 : side === 'far' ? W.y1 - l.y : side === 'left' ? l.x - W.x0 : W.x1 - l.x;
  };
  const rect = slice(0, length);
  return { internal, side, width, length, spanCenter, count, tread, rect, footprint: intersection(water, ringPoly(rect)), fromWall, slice, reach };
}

/** Pegadas de todos os elementos internos efetivos da piscina (gravados ou do tipo). */
export function poolInternalGeoms(pool: Pool, type: PoolType): PoolInternalGeom[] {
  const f = poolFrame(pool, type);
  if (!f) return [];
  const water = poolWaterPolygon(pool, type);
  return poolInternalsOf(pool, type).map((i) => poolInternalGeom(f, water, i));
}

/**
 * Posição do spa rente ao lado da piscina hospedeira: o contorno externo do spa encosta na água da piscina, de modo que
 * a borda do spa vira a mureta comum. Sem hospedeira válida, null.
 */
export function poolSpaPlacement(host: Pool, hostType: PoolType, spa: Pool, spaType: PoolType): { center: Vec2; rotation: number } | null {
  const link = spa.spaLink;
  if (!link || spa.shape === 'free') return null;
  const hf = poolFrame(host, hostType);
  if (!hf) return null;
  const probe = poolFrame({ ...spa, params: { ...spa.params, rotation: hf.rotation, center: { x: 0, y: 0 } } }, spaType);
  if (!probe) return null;
  const W = hf.water;
  const o = probe.outer;
  const midX = (o.x0 + o.x1) / 2;
  const midY = (o.y0 + o.y1) / 2;
  const off = link.offset ?? 0;
  let local: Vec2;
  if (link.side === 'far') local = { x: (W.x0 + W.x1) / 2 + off - midX, y: W.y1 - o.y0 };
  else if (link.side === 'near') local = { x: (W.x0 + W.x1) / 2 + off - midX, y: W.y0 - o.y1 };
  else if (link.side === 'left') local = { x: W.x0 - o.x1, y: (W.y0 + W.y1) / 2 + off - midY };
  else local = { x: W.x1 - o.x0, y: (W.y0 + W.y1) / 2 + off - midY };
  return { center: hf.toWorld(local), rotation: hf.rotation };
}

/** Altura da água do spa acima da água da piscina (m), padrão 0,3. */
export const POOL_SPA_RAISE = 0.3;

/**
 * Piscina com os valores derivados aplicados: o spa encostado ganha posição, rotação e cota de borda a partir da piscina
 * hospedeira. Piscina sem vínculo (ou com hospedeira ausente) volta como está.
 */
export function poolResolved(p: Project, pool: Pool): Pool {
  const link = pool.spaLink;
  if (!link || link.hostId === pool.id) return pool;
  const host = p.elements[link.hostId];
  if (!isPool(host) || host.spaLink) return pool;
  const hostType = poolTypeOf(p.poolTypes, host.typeId);
  const spaType = poolTypeOf(p.poolTypes, pool.typeId);
  const place = poolSpaPlacement(host, hostType, pool, spaType);
  if (!place) return pool;
  const hostLv = poolLevels(p, host, hostType);
  const spaWaterTop = hostLv.waterTop + (link.raise ?? POOL_SPA_RAISE);
  const topOffset = spaWaterTop + spaType.waterDrop - levelElevation(p, pool.levelId);
  return { ...pool, params: { ...pool.params, center: place.center, rotation: place.rotation }, topOffset };
}

/** Spas encostados na piscina `hostId`, já resolvidos. */
export function poolSpasOf(p: Project, hostId: Id): Pool[] {
  return Object.values(p.elements)
    .filter(isPool)
    .filter((x) => x.spaLink?.hostId === hostId)
    .map((x) => poolResolved(p, x));
}

/** Lado do spa que olha para a piscina (o oposto ao lado da piscina em que ele encosta). */
export const poolSpaFacingSide = (spa: Pool): PoolSide | null => (spa.spaLink ? poolOppositeSide(spa.spaLink.side) : null);
