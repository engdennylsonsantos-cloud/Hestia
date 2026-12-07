import type { Vec2 } from '@hestia/geom';
import { isGuardaCorpo, type Id, type Project } from '../types.ts';
import { distSeg } from './geometria.ts';
import type { EscadaResumo } from './tipos.ts';

/** Guarda-corpo da escada: hospedado nos dois lados, ou avulso (borda de laje, mezanino, livre) junto ao furo do pavimento de cima. */
export function guardaDaEscada(p: Project, escadaId: Id, topoId: Id | null, contorno: Vec2[][]): NonNullable<EscadaResumo['guardaCorpo']> {
  const out = { esquerdo: false, direito: false, avulsoNoTopo: false };
  for (const e of Object.values(p.elements)) {
    if (!isGuardaCorpo(e)) continue;
    const h = e.hospedeiro;
    if (h.tipo === 'escada' && h.escadaId === escadaId) {
      if (h.lados.esquerdo.lance) out.esquerdo = true;
      if (h.lados.direito.lance) out.direito = true;
    } else if (h.tipo === 'manual' && topoId && e.levelId === topoId) {
      const perto = h.caminho.some((q) => contorno.some((c) => c.some((v, i) => distSeg(q, v, c[(i + 1) % c.length]!) < 0.6)));
      if (perto) out.avulsoNoTopo = true;
    }
  }
  return out;
}
