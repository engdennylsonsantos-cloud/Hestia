import { difference, multiArea, union, type Vec2 } from '@hestia/geom';
import { poolParts, poolTroughRings } from '@hestia/engine';
import { formatQuantity, isPool, poolDefaultMepPoints, poolEdgePolygon, poolFrame, poolInfiniteSides, poolInternalGeoms, poolLevels, poolOutline, poolPolygon, poolResolved, poolSpasOf, poolTroughOf, poolTypeOf, poolWaterPolygon, poolWaterSurface, unitsOf, type Id, type Pool, type PoolType, type Project } from '@hestia/model';
import type { FloorOps } from './floors.ts';
import { mix } from './color.ts';
import { espessuraDeCorte, espessuraDeProjecao, type PlanPaint } from './style.ts';
import type { PlanTheme } from './types.ts';

/** Cor da água quando o material não está no projeto (azul transparente simples, sem shader). */
export const POOL_WATER_FALLBACK = '#3f9fd0';

/** Cor do revestimento quando o material não está no projeto. */
const POOL_LINING_FALLBACK = '#cfe3e8';

const materialColor = (p: Project, id: Id | undefined, fallback: string): string => (id ? p.materials[id]?.color ?? fallback : fallback);

/**
 * Desenho de planta da piscina (item 5): contorno externo, borda, linha d'água tracejada e símbolo dos pontos MEP. A
 * superfície da água é um preenchimento azul translúcido do material `mat_agua`; o shader de água fica para depois.
 * A parte sem desenho (contorno, água, quantitativos) mora no modelo e no motor; aqui só se pinta.
 */
export function poolOps(p: Project, levelId: Id, hidden: ReadonlySet<Id> | undefined, theme: PlanTheme, dark: boolean, paint: PlanPaint, scale = 100): FloorOps {
  const out: FloorOps = { fills: [], strokes: [], labels: [] };
  if (!paint.visible) return out;
  const corte = espessuraDeCorte(paint);
  const projecao = espessuraDeProjecao(paint);
  const base = dark ? theme.bg : '#ffffff';
  const ink = paint.color ?? theme.ink;
  const suave = mix(theme.ink, base, 0.35);
  for (const source of Object.values(p.elements)) {
    if (!isPool(source) || source.levelId !== levelId || hidden?.has(source.id)) continue;
    const el = poolResolved(p, source);
    const type = poolTypeOf(p.poolTypes, el.typeId);
    const outer = poolOutline(el, type);
    if (outer.length < 3) continue;
    // A água vai até o contorno nos lados infinitos (sem borda); o spa encostado cobre a borda da piscina.
    const waterPoly = poolWaterSurface(el, type);
    const spas = poolSpasOf(p, el.id).map((s) => poolPolygon(s, poolTypeOf(p.poolTypes, s.typeId)));
    const edgeAll = poolEdgePolygon(el, type);
    const edgePoly = spas.length > 0 ? difference(edgeAll, union(...spas)) : edgeAll;
    const waterId = type.waterMaterialId ?? 'mat_agua';
    const waterColor = materialColor(p, waterId, POOL_WATER_FALLBACK);
    if (edgePoly.length > 0) {
      out.fills.push({ polygons: edgePoly, color: materialColor(p, type.edgeMaterialId, POOL_LINING_FALLBACK), alpha: Math.max(0.15, paint.alpha) });
    }
    if (waterPoly.length > 0) {
      // Água: preenchimento translúcido, sempre atrás da borda e da linha d'água.
      out.fills.push({ polygons: waterPoly, color: waterColor, alpha: Math.min(0.85, Math.max(0.25, 0.55 * paint.alpha)), contour: false });
    }
    poolDetailOps(p, el, type, out, { ink, suave, projecao, waterColor });
    out.strokes.push({ pts: outer, closed: true, ...corte, color: ink, alpha: 1 });
    for (const poly of poolWaterPolygon(el, type)) out.strokes.push({ pts: poly[0] ?? [], closed: true, ...projecao, color: suave, alpha: 0.9, dash: [6, 3] });
    // Símbolo: dreno de fundo no centro e iluminação no lado oposto, pequenos, sempre legíveis.
    for (const point of poolDefaultMepPoints(el, type)) {
      if (point.kind !== 'drain' && point.kind !== 'light') continue;
      const r = (point.kind === 'drain' ? 0.12 : 0.06) * (scale / 100);
      const ring = Array.from({ length: 12 }, (_, i) => ({ x: point.at.x + r * Math.cos((2 * Math.PI * i) / 12), y: point.at.y + r * Math.sin((2 * Math.PI * i) / 12) }));
      out.strokes.push({ pts: ring, closed: true, ...projecao, color: ink, alpha: 0.9 });
    }
    const label = el.mark || type.code || type.name;
    if (label) {
      out.labels.push({ at: centroid(outer), text: label, color: ink, fontPx: 10, center: true });
    }
  }
  return out;
}

/** Centro do contorno (média dos vértices), usado pelo rótulo e pelo símbolo. */
export function centroid(ring: readonly { x: number; y: number }[]): { x: number; y: number } {
  const n = Math.max(1, ring.length);
  return { x: ring.reduce((s, q) => s + q.x, 0) / n, y: ring.reduce((s, q) => s + q.y, 0) / n };
}

/** Seleção: contorno externo reforçado. */
export function poolSelectionOps(p: Project, levelId: Id, selection: readonly Id[], theme: PlanTheme): import('./types.ts').StrokeOp[] {
  const selected = new Set(selection);
  const out: import('./types.ts').StrokeOp[] = [];
  for (const el of Object.values(p.elements)) {
    if (!isPool(el) || el.levelId !== levelId || !selected.has(el.id)) continue;
    const outer = poolOutline(poolResolved(p, el), poolTypeOf(p.poolTypes, el.typeId));
    if (outer.length >= 3) out.push({ pts: outer, closed: true, widthPx: 3, color: theme.select, alpha: 1 });
  }
  return out;
}

/** Área em planta da piscina, para o teste e o rótulo. */
/**
 * Detalhes da piscina em planta, convenção usual: elementos internos (degraus, prainha, banco, fundo inclinado) em
 * linhas tracejadas sob a água, com a cota (profundidade abaixo da água); a calha das bordas infinitas com a mureta
 * transbordante; a mureta do spa encostado.
 */
function poolDetailOps(
  p: Project,
  el: Pool,
  type: PoolType,
  out: FloorOps,
  st: { ink: string; suave: string; projecao: ReturnType<typeof espessuraDeProjecao>; waterColor: string },
): void {
  const f = poolFrame(el, type);
  if (!f) return;
  const lv = poolLevels(p, el, type);
  // Calha das bordas infinitas: o canal externo (preenchido com água) e a linha do vertedouro no contorno.
  const trough = poolTroughOf(el);
  for (const side of poolInfiniteSides(el)) {
    const r = poolTroughRings(f, side, trough, type.boxThickness);
    out.fills.push({ polygons: [[r.floor]], color: st.waterColor, alpha: 0.35, contour: false });
    out.strokes.push({ pts: [...r.floor, r.floor[0]!], closed: false, ...st.projecao, color: st.ink, alpha: 1 });
    out.strokes.push({ pts: [...r.lip, r.lip[0]!], closed: false, ...st.projecao, color: st.ink, alpha: 1 });
  }
  // Internos: o contorno de cada peça sob a água, tracejado.
  const parts = poolParts(p, el).filter((q) => q.kind === 'internal');
  for (const part of parts) {
    for (const poly of part.poly) out.strokes.push({ pts: poly[0] ?? [], closed: true, ...st.projecao, color: st.suave, alpha: 0.95, dash: [5, 3] });
  }
  const done = new Set<string>();
  for (const part of parts) {
    const key = part.internalId ?? '';
    if (done.has(key)) continue;
    done.add(key);
    const same = parts.filter((q) => q.internalId === key);
    const pts = same.flatMap((q) => q.poly.flatMap((poly) => poly[0] ?? []));
    if (pts.length === 0) continue;
    const depth = lv.waterTop - Math.max(...same.map((q) => q.z1));
    out.labels.push({ at: centroid(pts), text: `-${formatQuantity(unitsOf(p), 'length', depth, { decimals: 2, withUnit: false })}`, color: st.suave, fontPx: 8, center: true });
  }
  // Fundo inclinado: traços de nível ao longo da rampa e seta do raso para o fundo.
  for (const g of poolInternalGeoms(el, type)) {
    if (g.internal.kind !== 'slope') continue;
    const at = (s: number): Vec2 => centroid(g.slice(s, s + 1e-3));
    const n = Math.max(2, Math.round(g.length / 0.8));
    for (let k = 1; k < n; k++) {
      const s = (g.length * k) / n;
      const ring = g.slice(s, s + 1e-3);
      const edges = ring.map((q, i) => [q, ring[(i + 1) % ring.length]!] as const);
      const longest = edges.reduce((best, e) => (Math.hypot(e[1].x - e[0].x, e[1].y - e[0].y) > Math.hypot(best[1].x - best[0].x, best[1].y - best[0].y) ? e : best));
      out.strokes.push({ pts: [longest[0], longest[1]], closed: false, ...st.projecao, color: st.suave, alpha: 0.7, dash: [3, 4] });
    }
    out.strokes.push({ pts: [at(0.1), at(g.length - 0.1)], closed: false, ...st.projecao, color: st.suave, alpha: 0.95 });
    const tip = at(g.length - 0.1);
    const tail = at(Math.max(0.2, g.length - 0.45));
    const ang = Math.atan2(tip.y - tail.y, tip.x - tail.x);
    for (const da of [2.6, -2.6]) out.strokes.push({ pts: [tip, { x: tip.x + 0.15 * Math.cos(ang + da), y: tip.y + 0.15 * Math.sin(ang + da) }], closed: false, ...st.projecao, color: st.suave, alpha: 0.95 });
  }
}

export const poolPlanArea = (p: Project, pool: Pool): number => multiArea(poolPolygon(pool, poolTypeOf(p.poolTypes, pool.typeId)));

export { type Pool, type PoolType };
