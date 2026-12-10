import { asMulti, closeGapsSafe, pointInRing, ringArea, union, type Ring } from '@hestia/geom';
import { areaPlanOf, categoryById, isRoom, roomAreaPercent, roomIsExternal, type AreaPlan, type ColorScheme, type Id, type Project, type Room } from '@hestia/model';
import { t, type Lang } from './i18nMessages.ts';
import { wallFaces } from './faces.ts';
import { resolveRooms, type ResolvedRoom } from './rooms.ts';
import { projetoDeAmbientes } from './resolveParceiras.ts';

/** Paleta de reserva quando o esquema não define cor para o grupo. */
export const AREA_PALETTE: readonly string[] = ['#dbe7f3', '#f6e3c8', '#e2f0dc', '#e6e1f4', '#f3e7cf', '#e8eef2', '#e4e4e4', '#e7f1e4'];

/** Esquema da planta, se houver. */
export const schemeOf = (p: Pick<Project, 'colorSchemes'>, plan: Pick<AreaPlan, 'schemeId'>): ColorScheme | null => {
  if (!plan.schemeId) return null;
  return (p.colorSchemes ?? []).find((s) => s.id === plan.schemeId) ?? null;
};

const indexIn = <T>(list: readonly T[], id: Id, key: (t: T) => Id): number => Math.max(0, list.findIndex((x) => key(x) === id));

/**
 * Cor de um ambiente no esquema. Sem esquema, null (a planta fica sem preenchimento). Por categoria usa a
 * cor da categoria; por nível usa a paleta (ou o override); por faixa usa a faixa que contém a área.
 */
export function schemeColor(p: Project, plan: AreaPlan, room: Room, resolved: ResolvedRoom): string | null {
  const scheme = schemeOf(p, plan);
  if (!scheme) return null;
  if (scheme.by === 'category') {
    if (room.categoryId && scheme.overrides?.[room.categoryId]) return scheme.overrides[room.categoryId]!;
    const cat = categoryById(p, room.categoryId);
    if (cat) return cat.color;
    const cats = p.roomCategories ?? [];
    return AREA_PALETTE[indexIn(cats, room.categoryId ?? '', (c) => c.id) % AREA_PALETTE.length]!;
  }
  if (scheme.by === 'level') {
    if (scheme.overrides?.[room.levelId]) return scheme.overrides[room.levelId]!;
    return AREA_PALETTE[indexIn(p.levels, room.levelId, (l) => l.id) % AREA_PALETTE.length]!;
  }
  const range = (scheme.ranges ?? []).find((r) => resolved.area >= r.min && resolved.area < r.max);
  return range?.color ?? null;
}

export interface AreaLegendRow {
  id: string;
  label: string;
  color: string;
  count: number;
  area: number;
  percent: number;
}

/** Linhas da legenda: agrupadas por categoria ou por nível, com quantidade, área e percentual. */
export function areaLegendRows(p: Project, plan: AreaPlan, lang: Lang = 'pt'): AreaLegendRow[] {
  const scheme = schemeOf(p, plan);
  if (!scheme) return [];
  const rooms = Object.values(p.elements).filter((e): e is Room => e.kind === 'room' && e.levelId === plan.levelId);
  const resolved = new Map(resolveRooms(p, plan.levelId).map((r) => [r.roomId, r] as const));
  const groups = new Map<string, AreaLegendRow>();
  const total = [...resolved.values()].reduce((s, r) => s + r.area, 0);
  for (const room of rooms) {
    const r = resolved.get(room.id);
    if (!r || r.problem || r.duplicateOf !== undefined) continue;
    const color = schemeColor(p, plan, room, r);
    if (!color) continue;
    const label = scheme.by === 'level' ? (p.levels.find((l) => l.id === room.levelId)?.name ?? room.levelId) : (categoryById(p, room.categoryId)?.name ?? t(lang, 'egb_area_no_category'));
    const id = scheme.by === 'level' ? room.levelId : (room.categoryId ?? 'none');
    const row = groups.get(id) ?? { id, label, color, count: 0, area: 0, percent: 0 };
    row.count += 1;
    row.area += r.area;
    groups.set(id, row);
  }
  const out = [...groups.values()].sort((a, b) => b.area - a.area);
  for (const row of out) row.percent = total > 0 ? (row.area / total) * 100 : 0;
  return out;
}

export type AreaTableKind = 'room' | 'subtotal' | 'total' | 'closed' | 'external' | 'built';

/** Fechamento do pavimento: blocos de paredes com ambiente e vazios (pátios) descontados. */
export interface FloorFootprint {
  /** Anéis externos dos blocos que contêm ao menos um ambiente interno. */
  blocks: Ring[];
  /** Vazios internos sem ambiente interno (pátios e afins), descontados da área fechada. */
  voids: Ring[];
  /** Área fechada pela face externa das paredes externas, já sem os vazios. */
  closedArea: number;
}

/** Área do pavimento para o quadro: fechada, externas computadas e construída. */
export interface LevelAreaSummary {
  levelId: Id;
  levelName: string;
  /** Área fechada pela face externa das paredes externas (pátios internos fora; áreas externas também fora). */
  closedArea: number;
  /** Áreas externas computadas pelo percentual da categoria/ambiente. */
  externalArea: number;
  /** Área construída = fechada + externas computadas. */
  builtArea: number;
}

const EMPTY_FOOTPRINT: FloorFootprint = { blocks: [], voids: [], closedArea: 0 };
const footprintCache = new WeakMap<Project, Map<Id, FloorFootprint>>();

/** Ambientes válidos do nível, com o ponto e se a categoria é externa (para separar pátio de ambiente). */
function footprintRooms(p: Project, levelId: Id): Array<{ point: { x: number; y: number }; internal: boolean }> {
  const out: Array<{ point: { x: number; y: number }; internal: boolean }> = [];
  for (const r of resolveRooms(p, levelId)) {
    if (r.problem !== null || !r.polygon || r.duplicateOf !== undefined) continue;
    const room = p.elements[r.roomId];
    out.push({ point: r.point, internal: isRoom(room) ? !roomIsExternal(p, room) : true });
  }
  return out;
}

/**
 * Mede o fechamento de um pavimento pela face externa das paredes externas. A união das paredes dá os anéis externos
 * dos blocos; os furos que não contêm ambiente interno são vazios (pátios) e saem da área. Um bloco só entra quando
 * algum furo seu contém ambiente interno, para uma cerca ou um canteiro solto no terreno não vira área construída.
 */
export function floorFootprint(p: Project, levelId: Id): FloorFootprint {
  let byLevel = footprintCache.get(p);
  if (!byLevel) {
    byLevel = new Map();
    footprintCache.set(p, byLevel);
  }
  const hit = byLevel.get(levelId);
  if (hit) return hit;
  const faces = wallFaces(projetoDeAmbientes(p, levelId), levelId);
  const walls = faces.length ? closeGapsSafe(union(...faces.map((f) => asMulti(f.outline)))) : [];
  if (walls.length === 0) {
    byLevel.set(levelId, EMPTY_FOOTPRINT);
    return EMPTY_FOOTPRINT;
  }
  const rooms = footprintRooms(p, levelId);
  const blocks: Ring[] = [];
  const blockOutlines: Ring[] = [];
  for (const poly of walls) {
    const outer = poly[0];
    if (!outer) continue;
    const hasInternalRoom = poly.slice(1).some((hole) => rooms.some((r) => r.internal && pointInRing(r.point, hole)));
    if (!hasInternalRoom) continue;
    blocks.push(outer);
    blockOutlines.push(outer);
  }
  const voids: Ring[] = [];
  for (const poly of walls) {
    for (const hole of poly.slice(1)) {
      if (rooms.some((r) => r.internal && pointInRing(r.point, hole))) continue;
      const first = hole[0];
      if (first && blockOutlines.some((outer) => pointInRing(first, outer))) voids.push(hole);
    }
  }
  const gross = blocks.reduce((s, ring) => s + Math.abs(ringArea(ring)), 0);
  const voidArea = voids.reduce((s, ring) => s + Math.abs(ringArea(ring)), 0);
  const result: FloorFootprint = { blocks, voids, closedArea: Math.max(0, gross - voidArea) };
  byLevel.set(levelId, result);
  return result;
}

/** O ponto está dentro da área fechada (fora dos vazios como pátios)? */
export function pointInFloorFootprint(fp: FloorFootprint, at: { x: number; y: number }): boolean {
  return fp.blocks.some((ring) => pointInRing(at, ring)) && !fp.voids.some((ring) => pointInRing(at, ring));
}

/**
 * Quadro do pavimento: a área fechada vem das paredes; cada ambiente fora dela (ou de categoria externa) entra pelo
 * percentual próprio/da categoria. Área externa dentro da área fechada é descontada dela antes de ser computada, para
 * não contar duas vezes. O total do pavimento é a área construída.
 */
export function levelAreaSummary(p: Project, plan: Pick<AreaPlan, 'levelId'>): LevelAreaSummary {
  const fp = floorFootprint(p, plan.levelId);
  let closedArea = fp.closedArea;
  let externalArea = 0;
  for (const r of resolveRooms(p, plan.levelId)) {
    if (r.problem !== null || !r.polygon || r.duplicateOf !== undefined) continue;
    const room = p.elements[r.roomId];
    if (!isRoom(room)) continue;
    const external = roomIsExternal(p, room);
    const inside = pointInFloorFootprint(fp, r.point);
    if (external && inside) closedArea = Math.max(0, closedArea - r.area);
    if (!inside || external) externalArea += r.area * (roomAreaPercent(p, room) / 100);
  }
  const levelName = p.levels.find((l) => l.id === plan.levelId)?.name ?? '';
  return { levelId: plan.levelId, levelName, closedArea, externalArea, builtArea: closedArea + externalArea };
}

export interface AreaTableRow {
  kind: AreaTableKind;
  roomId?: Id;
  number: string;
  name: string;
  levelName: string;
  category: string;
  area: number;
  percent: number;
  perimeter: number;
  volume: number;
}

/** Linhas do quadro de áreas da planta: ambientes, subtotal do nível e total. */
export function areaTableRows(p: Project, plan: AreaPlan, lang: Lang = 'pt'): AreaTableRow[] {
  const rooms = Object.values(p.elements).filter((e): e is Room => e.kind === 'room' && e.levelId === plan.levelId);
  const resolved = new Map(resolveRooms(p, plan.levelId).map((r) => [r.roomId, r] as const));
  const rows: AreaTableRow[] = [];
  const levelName = p.levels.find((l) => l.id === plan.levelId)?.name ?? '';
  let total = 0;
  for (const room of rooms) {
    const r = resolved.get(room.id);
    if (!r || r.problem || r.duplicateOf !== undefined) continue;
    total += r.area;
    rows.push({
      kind: 'room',
      roomId: room.id,
      number: room.number,
      name: room.name,
      levelName,
      category: categoryById(p, room.categoryId)?.name ?? '',
      area: r.area,
      percent: 0,
      perimeter: r.perimeter,
      volume: r.volume,
    });
  }
  rows.sort((a, b) => a.number.localeCompare(b.number, lang === 'en' ? 'en' : 'pt-BR', { numeric: true }));
  for (const r of rows) r.percent = total > 0 ? (r.area / total) * 100 : 0;
  rows.push({ kind: 'subtotal', number: '', name: t(lang, 'egb_area_subtotal', { level: levelName }), levelName, category: '', area: total, percent: total > 0 ? 100 : 0, perimeter: 0, volume: 0 });
  rows.push({ kind: 'total', number: '', name: t(lang, 'egb_area_total'), levelName, category: '', area: total, percent: total > 0 ? 100 : 0, perimeter: 0, volume: 0 });
  return rows;
}

/** Planta de área de um id (atalho para a UI). */
export const planById = (p: Pick<Project, 'areaPlans'>, id: Id): AreaPlan | undefined => areaPlanOf(p, id);

/** Quadro geral de áreas de TODAS as plantas do projeto (usado na prancha geral). */
export function areaTableAllRows(p: Project, lang: Lang = 'pt'): AreaTableRow[] {
  const out: AreaTableRow[] = [];
  let total = 0;
  const summaries = new Set<Id>();
  for (const plan of p.areaPlans ?? []) {
    const rows = areaTableRows(p, plan, lang).filter((r) => r.kind === 'room');
    if (rows.length === 0) continue;
    out.push(...rows);
    if (summaries.has(plan.levelId)) continue;
    summaries.add(plan.levelId);
    const summary = levelAreaSummary(p, plan);
    const levelName = summary.levelName;
    const summaryRow = (kind: 'closed' | 'external' | 'built', name: string, area: number): AreaTableRow => ({
      kind,
      number: '',
      name,
      levelName,
      category: '',
      area,
      percent: 0,
      perimeter: 0,
      volume: 0,
    });
    out.push(summaryRow('closed', t(lang, 'egb_area_closed', { level: levelName }), summary.closedArea));
    out.push(summaryRow('external', t(lang, 'egb_area_external', { level: levelName }), summary.externalArea));
    out.push(summaryRow('built', t(lang, 'egb_area_built', { level: levelName }), summary.builtArea));
    total += summary.builtArea;
  }
  for (const r of out) r.percent = total > 0 ? (r.area / total) * 100 : 0;
  out.push({ kind: 'total', number: '', name: t(lang, 'egb_area_total'), levelName: '', category: '', area: total, percent: total > 0 ? 100 : 0, perimeter: 0, volume: 0 });
  return out;
}
