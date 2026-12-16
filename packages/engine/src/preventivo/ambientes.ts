import { boxOf, pointInPolygon, type Polygon, type Vec2 } from '@hestia/geom';
import { isComponent, type Component, type Id, type Project } from '@hestia/model';
import { resolveRooms } from '../rooms.ts';

/*
 * Ambientes do nível em forma simples para as conferências do preventivo (chuveiros, detectores, alarme e emergência): só os
 * fechados e sem duplicata, com o contorno resolvido. Funções puras e que não lançam.
 */

export interface AmbienteDoNivel {
  id: Id;
  nome: string;
  polygon: Polygon;
  /** Área líquida (em metros quadrados). */
  area: number;
  /** Pé-direito (m). */
  peDireito: number;
}

/** Ambientes fechados do nível, sem os duplicados. */
export function ambientesDoNivel(p: Project, nivelId: Id): AmbienteDoNivel[] {
  try {
    return resolveRooms(p, nivelId).flatMap((r) => (r.problem === null && r.polygon !== null && r.duplicateOf === undefined ? [{ id: r.roomId, nome: r.name, polygon: r.polygon, area: r.area, peDireito: r.ceilingHeight }] : []));
  } catch {
    return [];
  }
}

/** Ambiente que contém o ponto (m), ou `undefined`. */
export function ambienteDoPonto(ambientes: readonly AmbienteDoNivel[], q: Vec2): AmbienteDoNivel | undefined {
  return ambientes.find((a) => pointInPolygon(q, a.polygon));
}

/** Menor distância (mm) do ponto até qualquer aresta do contorno do ambiente (anel externo e furos). */
export function distanciaAteParedeMm(a: AmbienteDoNivel, q: Vec2): number {
  let melhor = Infinity;
  for (const ring of a.polygon) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const p1 = ring[j]!;
      const p2 = ring[i]!;
      const ex = p2.x - p1.x;
      const ey = p2.y - p1.y;
      const c2 = ex * ex + ey * ey;
      const t = c2 < 1e-12 ? 0 : Math.min(1, Math.max(0, ((q.x - p1.x) * ex + (q.y - p1.y) * ey) / c2));
      const d = Math.hypot(q.x - (p1.x + ex * t), q.y - (p1.y + ey * t));
      if (d < melhor) melhor = d;
    }
  }
  return melhor * 1000;
}

/** Retângulo envolvente (m) do anel externo do ambiente. */
export const caixaDoAmbiente = (a: AmbienteDoNivel): { minX: number; minY: number; maxX: number; maxY: number } => boxOf(a.polygon[0] ?? []);

/** Componentes do nível cuja família começa com o prefixo ou é uma das famílias dadas. */
export function componentesDoNivel(p: Project, nivelId: Id, familias: readonly string[]): Component[] {
  return Object.values(p.elements).filter((e): e is Component => isComponent(e) && e.levelId === nivelId && familias.includes(e.familyId));
}
