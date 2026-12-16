import { anelDaPlaca, medirRota, rotasDoNivel, pontosDaRotaEmMetros, type PlacaSugerida } from '@hestia/engine';
import { formatQuantity, unitsOf, type Id, type Project } from '@hestia/model';
import type { PreviewItem } from '@hestia/tools';

/*
 * Desenho das rotas de fuga na planta (M98): linha verde tracejada com seta no último trecho e o comprimento no meio, e a prévia
 * em cinza das placas sugeridas. Itens de prévia comuns (`PreviewItem`): a planta os desenha por cima do modelo; nada é gravado.
 */

/** Seta (duas linhas curtas) na ponta do último trecho. */
function setaNoFim(a: { x: number; y: number }, b: { x: number; y: number }): PreviewItem[] {
  const c = Math.hypot(b.x - a.x, b.y - a.y);
  if (c < 1e-6) return [];
  const ux = (b.x - a.x) / c;
  const uy = (b.y - a.y) / c;
  const t = Math.min(0.35, c / 2);
  const asa = (s: number): PreviewItem => ({ kind: 'line', a: b, b: { x: b.x - ux * t - s * uy * t * 0.5, y: b.y - uy * t + s * ux * t * 0.5 }, tone: 'covered' });
  return [asa(1), asa(-1)];
}

/** Itens da prévia para todas as rotas do nível. O comprimento mostrado é o da polilinha, ou o do caminhamento quando ela atravessa parede. */
export function previasDasRotas(p: Project, nivelId: Id): PreviewItem[] {
  const out: PreviewItem[] = [];
  const unidades = unitsOf(p);
  for (const r of rotasDoNivel(p, nivelId)) {
    const pts = pontosDaRotaEmMetros(r);
    for (let i = 1; i < pts.length; i++) out.push({ kind: 'line', a: pts[i - 1]!, b: pts[i]!, dashed: true, tone: r.saidaId === undefined ? 'uncovered' : 'covered' });
    if (pts.length >= 2) out.push(...setaNoFim(pts[pts.length - 2]!, pts[pts.length - 1]!));
    const m = medirRota(p, r.id);
    const mm = m.atravessaParede && m.alternativaMm !== undefined ? m.alternativaMm : m.comprimentoMm;
    const meio = pts[Math.floor((pts.length - 1) / 2)]!;
    const prox = pts[Math.floor((pts.length - 1) / 2) + 1] ?? meio;
    out.push({ kind: 'label', at: { x: (meio.x + prox.x) / 2, y: (meio.y + prox.y) / 2 }, text: formatQuantity(unidades, 'length', mm / 1000) });
  }
  return out;
}

/** Prévia em cinza das placas sugeridas. */
export const previasDasPlacas = (placas: readonly PlacaSugerida[]): PreviewItem[] =>
  placas.map((s) => ({ kind: 'polygon' as const, ring: anelDaPlaca(s), tone: 'suggested' as const }));
