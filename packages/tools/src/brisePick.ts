import { dist, pointInRing, type Vec2 } from '@hestia/geom';
import { brisePecasMundo, isBrise, type Id, type Project } from '@hestia/model';

function distToSegment(q: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
  return dist(q, { x: a.x + dx * t, y: a.y + dy * t });
}

function dentroOuPerto(poly: readonly Vec2[], at: Vec2, tol: number): boolean {
  if (poly.length < 3) return false;
  if (pointInRing(at, poly as Vec2[])) return true;
  for (let i = 0; i < poly.length; i++) if (distToSegment(at, poly[i]!, poly[(i + 1) % poly.length]!) <= tol) return true;
  return false;
}

/** Brise sob o cursor em planta (peças ou eixo), no nível ativo; oculto não é alvo. */
export function pickBriseAt(p: Project, levelId: Id, at: Vec2, mpp: number, hidden?: ReadonlySet<Id>): Id | null {
  const tol = 4 * mpp;
  const brises = Object.values(p.elements)
    .filter((e): e is Extract<Project['elements'][string], { kind: 'brise' }> => isBrise(e) && e.levelId === levelId && !hidden?.has(e.id))
    .sort((a, b) => b.order - a.order);
  for (const b of brises) {
    const pecas = brisePecasMundo(p, b);
    if (pecas.some((q) => dentroOuPerto(q.poligono, at, tol))) return b.id;
    if (distToSegment(at, b.a, b.b) <= tol) return b.id;
  }
  return null;
}

export function briseIdsInBox(p: Project, levelId: Id, a: Vec2, b: Vec2, hidden?: ReadonlySet<Id>): Id[] {
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
  const dentro = (q: Vec2): boolean => q.x >= minX && q.x <= maxX && q.y >= minY && q.y <= maxY;
  const ids: Id[] = [];
  for (const e of Object.values(p.elements)) {
    if (!isBrise(e) || e.levelId !== levelId || hidden?.has(e.id)) continue;
    const pecas = brisePecasMundo(p, e);
    const pontos = pecas.length > 0 ? pecas.flatMap((q) => q.poligono) : [e.a, e.b];
    if (pontos.some(dentro)) ids.push(e.id);
  }
  return ids;
}
