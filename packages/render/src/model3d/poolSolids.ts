import { offsetMulti } from '@hestia/geom';
import { poolParts } from '@hestia/engine';
import { isPool, type Id, type Project } from '@hestia/model';
import { batchOf, extrudePolygon, ofElement, type SolidBatch } from './solids.ts';

/**
 * Sólidos 3D das piscinas de um nível: caixa (fundo e paredes com espessura), capa da borda, elementos internos
 * (degraus, prainha, banco e fundo inclinado), calha da borda infinita, muro de arrimo e o corpo da água (material da
 * água do tipo). As peças vêm de `poolParts` (as mesmas do corte); aqui só se extrudam, um lote por material.
 */
export function buildPoolSolids(p: Project, levelId: Id, oculto?: (id: Id) => boolean): SolidBatch[] {
  const byMat = new Map<Id, SolidBatch>();
  for (const el of Object.values(p.elements)) {
    if (!isPool(el) || el.levelId !== levelId || oculto?.(el.id)) continue;
    for (const part of poolParts(p, el)) {
      const b = batchOf(byMat, part.materialId, 'pool');
      ofElement(b, el.id, () => {
        // A água entra 4 mm dentro da caixa (e acima do fundo) para não brigar com as faces coplanares do revestimento.
        const poly3d = part.kind === 'water' ? offsetMulti(part.poly, -0.004) : part.poly;
        const z0 = part.kind === 'water' ? part.z0 + 0.004 : part.z0;
        for (const poly of poly3d) extrudePolygon(b, poly, z0, part.z1, part.top ? (x, y) => part.top!({ x, y }) : undefined);
      });
    }
  }
  return [...byMat.values()];
}
