import { difference, dist, intersection, multiArea, pointInMulti, type MultiPolygon, type Vec2 } from '@hestia/geom';
import { isPool, levelElevation, poolResolved, poolAverageDepth, poolEdgePerimeter, poolInternalsOf, poolOutline, poolPolygon, poolTypeOf, poolWaterDepth, poolWaterPolygon, poolWaterRing, type HatchKind, type Id, type Pool, type PoolInternal, type PoolType, type Project, type Slab } from '@hestia/model';
import { lineIntervals, prismProjection, rect, sectionFrame, type SectionLine } from './sectionGeom.ts';
import { poolParts, type PoolPart, type PoolPartKind } from './poolParts.ts';

/** Piscinas do nível, na ordem de criação. */
export function poolsOnLevel(p: Project, levelId: Id): Pool[] {
  return Object.values(p.elements)
    .filter(isPool)
    .filter((x) => x.levelId === levelId)
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Piscina de um projeto pelo id. */
export const poolById = (p: Project, id: Id): Pool | undefined => {
  const e = p.elements[id];
  return isPool(e) ? e : undefined;
};

/** Tipo da piscina pelo id gravado (fallback: o primeiro do projeto ou os padrões). */
export const poolTypeFor = (p: Project, pool: Pool): PoolType => poolTypeOf(p.poolTypes, pool.typeId);

export interface PoolInternalsQuantity {
  /** Área de revestimento acrescentada pelos elementos internos (metros quadrados). */
  liningArea: number;
  /** Volume de água que os elementos internos tiram (metros cúbicos). */
  waterRemoved: number;
}

/**
 * Quantitativos da piscina (item 5): volume de água, área de revestimento e perímetro de borda. O fundo é o plano
 * médio quando há fundo inclinado; os elementos internos somam revestimento e tiram volume, de forma conservadora.
 */
export interface PoolQuantity {
  poolId: Id;
  typeId: Id;
  levelId: Id;
  /** Área do contorno externo (borda incluída), metros quadrados. */
  planArea: number;
  /** Área da superfície da água (contorno menos a borda), metros quadrados. */
  waterArea: number;
  /** Perímetro do contorno externo (perímetro de borda), m. */
  edgePerimeter: number;
  /** Perímetro interno da água, m. */
  waterPerimeter: number;
  /** Profundidade nominal do tipo, m. */
  depth: number;
  /** Profundidade média da água (fundo inclinado usa a média), m. */
  averageDepth: number;
  /** Altura da água abaixo da borda, m. */
  waterDrop: number;
  /** Profundidade da água (média menos a altura abaixo da borda), m. */
  waterDepth: number;
  /** Volume de água, metros cúbicos. */
  waterVolume: number;
  /** Área de revestimento (fundo + paredes + elementos internos), metros quadrados. */
  liningArea: number;
  /** Parcela do fundo, metros quadrados. */
  floorLiningArea: number;
  /** Parcela das paredes, metros quadrados. */
  wallLiningArea: number;
  /** Parcela dos elementos internos, metros quadrados. */
  internalsLiningArea: number;
  /** Área da borda em planta (contorno externo menos água), metros quadrados. */
  edgeArea: number;
  /** Volume da caixa abaixo da borda (paredes e fundo), metros cúbicos. */
  boxVolume: number;
  internals: PoolInternalsQuantity;
}

const ringLength = (ring: readonly Vec2[]): number => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) s += dist(ring[i]!, ring[(i + 1) % ring.length]!);
  return s;
};

/** Soma de revestimento e volume tirado por um elemento interno. */
function internalQuantities(internal: PoolInternal, type: PoolType, waterArea: number): { lining: number; removed: number } {
  const width = Math.max(0, internal.width ?? 0);
  const length = Math.max(0, internal.length ?? 0);
  const depth = Math.max(0, internal.depth ?? 0);
  switch (internal.kind) {
    case 'steps': {
      const n = Math.max(1, Math.round(internal.steps ?? 3));
      const tread = Math.max(0.15, length || 0.3);
      const riser = Math.max(0.1, depth || type.depth / (n + 1));
      const w = width || Math.min(2, Math.sqrt(waterArea));
      return { lining: n * w * (tread + riser), removed: (n * w * tread * riser) / 2 };
    }
    case 'beach':
      return { lining: width * length, removed: width * length * Math.max(0, type.depth - type.waterDrop) };
    case 'bench':
      return { lining: width * (length + 2 * depth), removed: width * length * depth };
    case 'slope': {
      const shallow = Math.max(0, internal.depth ?? type.depth * 0.5);
      const deep = Math.max(shallow, internal.deepDepth ?? type.depth);
      const run = Math.max(0.5, internal.length ?? Math.max(1, Math.sqrt(waterArea)));
      const extra = waterArea * (Math.sqrt(1 + ((deep - shallow) / run) ** 2) - 1);
      return { lining: extra, removed: 0 };
    }
  }
}

export function poolQuantity(p: Project, pool: Pool): PoolQuantity {
  const type = poolTypeFor(p, pool);
  const polygon = poolPolygon(pool, type);
  const waterPolygon = poolWaterPolygon(pool, type);
  const planArea = multiArea(polygon);
  const waterArea = multiArea(waterPolygon);
  const edgePerimeter = poolEdgePerimeter(pool, type);
  const waterRing = poolWaterRing(pool, type);
  const waterPerimeter = ringLength(waterRing);
  const averageDepth = poolAverageDepth(pool, type);
  const waterDepth = Math.max(0, averageDepth - type.waterDrop);
  let liningExtra = 0;
  let removed = 0;
  for (const internal of poolInternalsOf(pool, type)) {
    const q = internalQuantities(internal, type, waterArea);
    liningExtra += q.lining;
    removed += q.removed;
  }
  const floorLiningArea = waterArea + (poolInternalsOf(pool, type).some((i) => i.kind === 'slope') ? 0 : 0);
  const wallLiningArea = waterPerimeter * waterDepth;
  const waterVolume = Math.max(0, waterArea * waterDepth - removed);
  const boxVolume = Math.max(0, planArea * (type.depth + type.boxThickness) - waterArea * Math.max(0, type.depth));
  return {
    poolId: pool.id,
    typeId: pool.typeId,
    levelId: pool.levelId,
    planArea,
    waterArea,
    edgePerimeter,
    waterPerimeter,
    depth: type.depth,
    averageDepth,
    waterDrop: type.waterDrop,
    waterDepth,
    waterVolume,
    liningArea: floorLiningArea + wallLiningArea + liningExtra,
    floorLiningArea,
    wallLiningArea,
    internalsLiningArea: liningExtra,
    edgeArea: Math.max(0, planArea - waterArea),
    boxVolume,
    internals: { liningArea: liningExtra, waterRemoved: removed },
  };
}

/** Quantitativos de todas as piscinas de um nível (ou do projeto, sem nível). */
export function poolQuantities(p: Project, levelId?: Id): PoolQuantity[] {
  const pools = Object.values(p.elements).filter(isPool).filter((x) => levelId === undefined || x.levelId === levelId);
  return pools.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((x) => poolQuantity(p, x));
}

/** Soma dos quantitativos de um conjunto de piscinas. */
export function somaPoolQuantities(qs: readonly PoolQuantity[]): { waterVolume: number; liningArea: number; edgePerimeter: number } {
  return qs.reduce(
    (s, q) => ({ waterVolume: s.waterVolume + q.waterVolume, liningArea: s.liningArea + q.liningArea, edgePerimeter: s.edgePerimeter + q.edgePerimeter }),
    { waterVolume: 0, liningArea: 0, edgePerimeter: 0 },
  );
}

/**
 * Recorte que a piscina faz na laje `slab`: o contorno externo (a caixa ocupa a laje) quando a piscina está no mesmo
 * nível e o contorno cabe inteiro na laje; senão null. A laje já resolve os furos; este é o contrato para os testes e
 * para a junção.
 */
export function poolHolesForSlab(p: Project, slab: Slab): Vec2[][] {
  return poolHolesForHost(p, slab.levelId, [[slab.boundary, ...slab.holes]]);
}

/** Recorte que as piscinas do nível fazem num hospedeiro horizontal (laje ou piso): o contorno externo de cada uma que cabe inteira nele. */
export function poolHolesForHost(p: Project, levelId: Id, host: MultiPolygon): Vec2[][] {
  const out: Vec2[][] = [];
  for (const source of Object.values(p.elements)) {
    if (!isPool(source) || source.cutHost === false || source.levelId !== levelId) continue;
    const pool = poolResolved(p, source);
    const type = poolTypeFor(p, pool);
    const ring = poolOutline(pool, type);
    if (ring.length < 3) continue;
    if (!ring.every((q) => pointInMulti(q, host))) continue;
    out.push(ring);
  }
  return out;
}

/** Piscinas cujo contorno corta a laje `slab` (as que entram em `poolHolesForSlab`). */
export function poolsCortandoLaje(p: Project, slab: Slab): Pool[] {
  const holes = new Set(poolHolesForSlab(p, slab).map((r) => r[0]));
  return Object.values(p.elements)
    .filter(isPool)
    .filter((pool) => pool.levelId === slab.levelId && pool.cutHost !== false)
    .filter((pool) => holes.has(poolOutline(pool, poolTypeFor(p, pool))[0]));
}

/** Um plano de corte/elevação para a piscina: cortes e itens vistos além do plano, em (t, z). */
export interface PoolSectionPiece {
  poolId: Id;
  materialId: Id;
  kind: PoolPartKind;
  polygons: MultiPolygon;
  /** Hachura própria do corte (água). */
  hatch?: HatchKind;
  /** Distância do plano de corte ao ponto mais próximo (peças vistas além do plano). */
  depth?: number;
}

export interface PoolSection {
  cut: PoolSectionPiece[];
  beyond: PoolSectionPiece[];
  zMin: number;
  zMax: number;
}

const RANK: Record<PoolPartKind, number> = { wall: 0, edge: 0, lip: 1, water: 2, floor: 3, internal: 4, trough: 5 };

/**
 * Corte da piscina: caixa (paredes e fundo com espessura), borda, água (com hachura de água, sem o que os internos
 * ocupam), degraus, prainha, banco, fundo inclinado, calha e muro de arrimo. O plano segue a seção da vista (linha a→b);
 * a cota do topo é a do nível mais o `topOffset`. Sem interseção, devolve vazio. Peças acima do nível vistas além do
 * plano entram em `beyond` (elevação).
 */
export function sectionOfPool(p: Project, pool: Pool, line: SectionLine): PoolSection {
  const empty: PoolSection = { cut: [], beyond: [], zMin: 0, zMax: 0 };
  const parts = poolParts(p, pool);
  if (parts.length === 0) return empty;
  const { d, n, slab, length } = sectionFrame(line);
  const along = (v: Vec2): number => (v.x - line.a.x) * d.x + (v.y - line.a.y) * d.y;
  const dist = (v: Vec2): number => (v.x - line.a.x) * n.x + (v.y - line.a.y) * n.y;
  const cutPieces: Array<{ part: PoolPart; polys: MultiPolygon; order: number }> = [];
  let zMin = Infinity;
  let zMax = -Infinity;
  parts.forEach((part, order) => {
    if (part.kind === 'edge') return; // a capa da borda é desenhada junto com a parede (sectionZ1)
    const polys: MultiPolygon = [];
    for (const poly of part.poly) {
      // O corte vale só entre a e b: o trecho da piscina além das pontas da linha fica de fora.
      for (const [a, b] of lineIntervals(poly, line.a, d, n).map(([x, y]) => [Math.max(0, x), Math.min(length, y)] as [number, number]).filter(([x, y]) => y - x > 1e-6)) {
        const z1 = part.sectionZ1 ?? part.z1;
        if (part.top) {
          const at = (t: number): number => part.top!({ x: line.a.x + d.x * t, y: line.a.y + d.y * t });
          polys.push([rect(a, b, part.z0, at(a), at(b))]);
        } else polys.push([rect(a, b, part.z0, z1)]);
        zMin = Math.min(zMin, part.z0);
        zMax = Math.max(zMax, part.top ? Math.max(part.top({ x: line.a.x + d.x * a, y: line.a.y + d.y * a }), part.top({ x: line.a.x + d.x * b, y: line.a.y + d.y * b })) : z1);
      }
    }
    // Uma peça de corte por trecho (as duas paredes de um corte são dois polígonos, como no desenho de cada uma).
    for (const poly of polys) cutPieces.push({ part, polys: [poly], order });
  });
  // A água não aparece onde há sólido interno (degraus, prainha, banco e fundo inclinado).
  const solids = cutPieces.filter((c) => c.part.kind === 'internal').flatMap((c) => c.polys);
  const cut: PoolSectionPiece[] = cutPieces
    .sort((x, y) => RANK[x.part.kind] - RANK[y.part.kind] || x.order - y.order)
    .map((c) => ({
      poolId: c.part.poolId,
      materialId: c.part.materialId,
      kind: c.part.kind,
      polygons: c.part.kind === 'water' && solids.length > 0 ? difference(c.polys, solids) : c.polys,
      ...(c.part.hatch ? { hatch: c.part.hatch } : {}),
    }))
    .filter((c) => c.polygons.length > 0);
  // Elevação: o que fica acima do nível (borda de piscina elevada, muro de arrimo, calha) visto além do plano.
  const levelZ = poolLevelZ(p, pool);
  const beyond: PoolSectionPiece[] = [];
  for (const part of parts) {
    if (part.kind === 'water' || part.kind === 'floor' || part.kind === 'internal' || part.z1 <= levelZ + 1e-3) continue;
    for (const poly of intersection(part.poly, slab)) {
      const ring = poly[0];
      if (!ring || ring.length < 3) continue;
      const z0 = Math.max(part.z0, levelZ);
      const proj = prismProjection(ring, along, () => z0, () => part.z1);
      if (proj.length === 0) continue;
      const near = Math.max(0, Math.min(...ring.map(dist).map((v) => Math.abs(v))));
      beyond.push({ poolId: part.poolId, materialId: part.materialId, kind: part.kind, polygons: proj, depth: near });
      zMin = Math.min(zMin, z0);
      zMax = Math.max(zMax, part.z1);
    }
  }
  if (cut.length === 0 && beyond.length === 0) return empty;
  return { cut, beyond, zMin, zMax };
}

const poolLevelZ = (p: Project, pool: Pool): number => levelElevation(p, pool.levelId);

/** Cortes de todas as piscinas do nível. */
export function sectionOfPools(p: Project, levelId: Id, line: SectionLine): PoolSection {
  const out: PoolSection = { cut: [], beyond: [], zMin: Infinity, zMax: -Infinity };
  for (const pool of poolsOnLevel(p, levelId)) {
    const s = sectionOfPool(p, pool, line);
    out.cut.push(...s.cut);
    out.beyond.push(...s.beyond);
    if (s.cut.length > 0 || s.beyond.length > 0) {
      out.zMin = Math.min(out.zMin, s.zMin);
      out.zMax = Math.max(out.zMax, s.zMax);
    }
  }
  if (!Number.isFinite(out.zMin)) out.zMin = 0;
  if (!Number.isFinite(out.zMax)) out.zMax = 0;
  return out;
}

/** Cota da água no ponto (para o 3D e o corte): topo do nível menos a altura da água abaixo da borda. */
export const poolWaterTopZ = (p: Project, pool: Pool): number => levelElevation(p, pool.levelId) + (poolResolved(p, pool).topOffset ?? 0) - poolTypeFor(p, pool).waterDrop;

/** Profundidade da água usada pela superfície (o fundo inclinado não muda a cota do nível d'água). */
export const poolWaterDepthOf = (p: Project, pool: Pool): number => poolWaterDepth(poolTypeFor(p, pool));
