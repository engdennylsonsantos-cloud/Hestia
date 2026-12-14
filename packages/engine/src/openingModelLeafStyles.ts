import type { PartMotion } from './openingModelTypes.ts';
import { addPart, box, type Ctx } from './openingModelContext.ts';

/** Largura típica de uma tábua do lambri (m). */
const BOARD_WIDTH = 0.09;
/** Relevo das tábuas além de cada face da folha (m). */
const BOARD_PROUD = 0.003;
/** Largura do quadro fino da folha toda em vidro (m). */
export const FULLGLASS_FRAME = 0.03;

/** Folha em tábuas verticais (`boards`): painéis `leafPanel` em relevo de 3 mm nas duas faces. */
export function addBoardsDetails(
  c: Ctx,
  index: number,
  t0: number,
  t1: number,
  sSpan: { s0: number; s1: number },
  z0: number,
  z1: number,
  motion: PartMotion,
): void {
  const largura = t1 - t0;
  if (!(largura > 0)) return;
  const n = Math.max(1, Math.round(largura / BOARD_WIDTH));
  const passo = largura / n;
  const gap = Math.min(0.002, passo * 0.05);
  for (let k = 0; k < n; k++) {
    const a = t0 + k * passo + gap / 2;
    const b = t0 + (k + 1) * passo - gap / 2;
    addPart(c, `leaf-${index}-board-${k}`, 'leafPanel', 'leaf', box(a, b, sSpan.s0 - BOARD_PROUD, sSpan.s1 + BOARD_PROUD, z0, z1), {
      motion,
      leaf: index,
    });
  }
}

/** Folha toda em vidro (`fullglass`): quadro fino de 3 cm nas quatro bordas e vidro no vão interno. */
export function addFullGlassLeafParts(
  c: Ctx,
  index: number,
  t0: number,
  t1: number,
  sSpan: { s0: number; s1: number },
  z: { z0: number; z1: number },
  motion: PartMotion,
): void {
  const opts = { motion, leaf: index };
  const fw = Math.min(FULLGLASS_FRAME, (t1 - t0) / 3, (z.z1 - z.z0) / 3);
  const innerL = t0 + fw;
  const innerR = t1 - fw;
  const innerZ0 = z.z0 + fw;
  const innerZ1 = z.z1 - fw;
  addPart(c, `leaf-${index}-left`, 'leaf', 'leaf', box(t0, innerL, sSpan.s0, sSpan.s1, z.z0, z.z1), opts);
  addPart(c, `leaf-${index}-right`, 'leaf', 'leaf', box(innerR, t1, sSpan.s0, sSpan.s1, z.z0, z.z1), opts);
  addPart(c, `leaf-${index}-top`, 'leaf', 'leaf', box(innerL, innerR, sSpan.s0, sSpan.s1, innerZ1, z.z1), opts);
  addPart(c, `leaf-${index}-bottom`, 'leaf', 'leaf', box(innerL, innerR, sSpan.s0, sSpan.s1, z.z0, innerZ0), opts);
  const sMid = (sSpan.s0 + sSpan.s1) / 2;
  addPart(c, `glass-${index}`, 'glass', 'glass', box(innerL, innerR, sMid - c.G / 2, sMid + c.G / 2, innerZ0, innerZ1), {
    ...opts,
    glassKind: c.t.glassKind,
  });
}
