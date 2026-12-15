import { intersection, type Polygon, type Vec2 } from '@hestia/geom';
import { brisePecasMundo, isBrise, type Id, type Project } from '@hestia/model';
import { EPS_T, lineIntervals, rect, sectionFrame, type SectionLine } from './sectionGeom.ts';
import type { SectionBeyond, SectionOrigin } from './section.ts';

export interface BriseSectionCut {
  materialId: Id;
  polygon: Polygon;
  origin: SectionOrigin;
}

export interface BriseSection {
  cut: BriseSectionCut[];
  beyond: SectionBeyond[];
  zMin: number;
  zMax: number;
}

/**
 * Brise/painel de ripas no corte e na elevação: cada ripa/montante é um prisma vertical no referencial local do traçado;
 * a linha de corte gera as regiões cortadas (t×z) e a profundidade de visão gera as projetadas (`beyond`).
 */
export function sectionOfBrise(p: Project, levelId: Id, line: SectionLine): BriseSection {
  const { length, d, n, slab } = sectionFrame(line);
  const out: BriseSection = { cut: [], beyond: [], zMin: Infinity, zMax: -Infinity };
  if (length < 1e-6) return out;
  const along = (q: Vec2): number => (q.x - line.a.x) * d.x + (q.y - line.a.y) * d.y;
  const dist = (q: Vec2): number => (q.x - line.a.x) * n.x + (q.y - line.a.y) * n.y;
  for (const brise of Object.values(p.elements)) {
    if (!isBrise(brise) || brise.levelId !== levelId) continue;
    for (const parte of brisePecasMundo(p, brise)) {
      const origin: SectionOrigin = { briseId: brise.id };
      for (const [t0, t1] of lineIntervals([parte.poligono], line.a, d, n)) {
        const lo = Math.max(0, t0);
        const hi = Math.min(length, t1);
        if (hi - lo < EPS_T) continue;
        out.cut.push({ materialId: parte.materialId, polygon: [rect(lo, hi, parte.z0, parte.z1)], origin });
        out.zMin = Math.min(out.zMin, parte.z0);
        out.zMax = Math.max(out.zMax, parte.z1);
      }
      for (const sp of intersection([[parte.poligono]], slab)) {
        const outer = sp[0];
        if (!outer || outer.length < 3) continue;
        const ts = outer.map(along);
        const tMin = Math.max(0, Math.min(...ts));
        const tMax = Math.min(length, Math.max(...ts));
        if (tMax - tMin < EPS_T) continue;
        out.beyond.push({
          ...origin,
          materialId: parte.materialId,
          layerIndex: 0,
          depth: Math.max(0, Math.min(...outer.map(dist))),
          polygons: [[rect(tMin, tMax, parte.z0, parte.z1)]],
        });
        out.zMin = Math.min(out.zMin, parte.z0);
        out.zMax = Math.max(out.zMax, parte.z1);
      }
    }
  }
  return out;
}
