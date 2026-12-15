import { pegadaDoComponente } from '@hestia/engine';
import type { Component, Project } from '@hestia/model';
import { contornoDaPreviaEmPlanta, type PlanTheme } from '@hestia/render';
import type { PreviewItem } from '@hestia/tools';

/*
 * Fantasma da inserção ao vivo (Biblioteca, pontos elétricos, aparelhos, preventivo): usa o símbolo/contorno real da
 * família na planta, como o desenho final, em vez de só a pega retangular. Tudo tracejado e sem preenchimento, para
 * não competir com o modelo existente. O retângulo da pegada fica como reserva para famílias sem peças nem símbolo.
 */

/** Converte o contorno do componente em itens de prévia tracejados (linhas e polígonos). */
export function previaDoComponenteEmPlanta(p: Project, c: Component, theme: PlanTheme): PreviewItem[] {
  const out: PreviewItem[] = [];
  const vistos = new Set<string>();
  const chave = (pts: readonly { x: number; y: number }[], fechado: boolean): string =>
    `${fechado ? 'c' : 'l'}:${pts.map((q) => `${q.x.toFixed(5)},${q.y.toFixed(5)}`).join(';')}`; // units-ok: chave de cache de contorno em coordenadas do modelo
  for (const traco of contornoDaPreviaEmPlanta(p, c, theme)) {
    const pts = traco.pts;
    if (pts.length < 2) continue;
    if (traco.closed && pts.length >= 3) {
      const k = chave(pts, true);
      if (vistos.has(k)) continue;
      vistos.add(k);
      out.push({ kind: 'polygon', ring: pts.map((q) => ({ x: q.x, y: q.y })), dashed: true });
      continue;
    }
    // Traço aberto (arco, linha, polilinha): a prévia só entende segmentos de dois pontos.
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) continue;
      const k = chave([a, b], false);
      if (vistos.has(k) || vistos.has(chave([b, a], false))) continue;
      vistos.add(k);
      out.push({ kind: 'line', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, dashed: true });
    }
  }
  if (out.length > 0) return out;
  // Reserva: sem símbolo nem peças, a pegada ainda mostra o tamanho e a orientação.
  for (const poly of pegadaDoComponente(p, c)) {
    const ring = poly[0];
    if (ring && ring.length >= 3) out.push({ kind: 'polygon', ring: ring.map((q) => ({ x: q.x, y: q.y })), dashed: true });
  }
  return out;
}
