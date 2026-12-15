import { brisePecasMundo, isBrise, type Id, type Project } from '@hestia/model';
import { batchOf, extrudePolygon, ofElement, type SolidBatch } from './solids.ts';

/** Sólidos 3D dos brises de um nível: cada ripa e montante é extrudado verticalmente no material da parte. */
export function buildBriseSolids(p: Project, levelId: Id, oculto?: (id: Id) => boolean): SolidBatch[] {
  const byMat = new Map<Id, SolidBatch>();
  for (const el of Object.values(p.elements)) {
    if (!isBrise(el) || el.levelId !== levelId || oculto?.(el.id)) continue;
    for (const part of brisePecasMundo(p, el)) {
      if (!(part.z1 - part.z0 > 1e-6) || part.poligono.length < 3) continue;
      const b = batchOf(byMat, part.materialId, 'brise');
      ofElement(b, el.id, () => extrudePolygon(b, [part.poligono], part.z0, part.z1));
    }
  }
  return [...byMat.values()];
}
