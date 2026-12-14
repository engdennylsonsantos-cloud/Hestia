import { convexHull, type Vec2 } from '@hestia/geom';
import type { Generic } from '@hestia/model';

/** Contorno em planta do genérico: o gravado (`outline`), ou o casco convexo da malha quando ausente. */
export function contornoDoGenerico(e: Generic): Vec2[] {
  if (e.outline && e.outline.length >= 3) return e.outline;
  const pos = e.mesh.positions;
  const pts: Vec2[] = [];
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i]!, y = pos[i + 1]!;
    if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
  }
  return pts.length >= 3 ? convexHull(pts) : [];
}
