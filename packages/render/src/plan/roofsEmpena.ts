import { add, cross, dist, dot, mid, norm, perp, pointInMulti, sub, type MultiPolygon, type Vec2 } from '@hestia/geom';
import type { ResolvedRoof } from '@hestia/engine';
import { boundaryKindsOf } from '@hestia/engine/src/roofShapes.ts';
import type { Roof } from '@hestia/model';
import { mmNoModelo } from './roofsRotulos.ts';
import type { Espessura, PlanTheme, StrokeOp } from './types.ts';

/** Base do símbolo de empena em mm de papel (o triângulo de perfil). */
export const EMPENA_BASE_MM = 2.6;
/** Altura do símbolo de empena em mm de papel, do lado de dentro do telhado. */
export const EMPENA_ALTURA_MM = 1.8;

/** Ponto deslocado na normal `n` a uma distância pequena, para achar o lado de dentro da cobertura. */
const probe = (m: Vec2, n: Vec2, d: number): Vec2 => ({ x: m.x + n.x * d, y: m.y + n.y * d });

/** Normal de `a`→`b` que aponta para dentro da cobertura (a que cai sobre as águas); a outra, se nenhuma cair. */
function inwardNormal(a: Vec2, b: Vec2, foot: MultiPolygon, escala: number): Vec2 {
  const m = mid(a, b);
  const n = perp(norm(sub(b, a)));
  const d = Math.max(mmNoModelo(0.2, escala), 1e-4);
  if (pointInMulti(probe(m, n, d), foot)) return n;
  const oposto = { x: -n.x, y: -n.y };
  if (pointInMulti(probe(m, oposto, d), foot)) return oposto;
  return n;
}

/**
 * Símbolo de perfil da empena, como o Revit e o Archicad desenham a aresta sem inclinação: um triângulo pequeno com a
 * base sobre a aresta, no meio dela, e o vértice apontando para dentro do telhado. O tamanho é em mm de papel (escala 1:
 * `escala`), então a planta o vê crescer com o zoom, sem depender do zoom para a geometria. A linha da empena continua
 * sendo desenhada à parte, na cor da tinta.
 */
export function gableSymbolOps(a: Vec2, b: Vec2, foot: MultiPolygon, theme: PlanTheme, espessura: Espessura, escala: number): StrokeOp[] {
  const t = norm(sub(b, a));
  const n = inwardNormal(a, b, foot, escala);
  const m = mid(a, b);
  const meiaBase = mmNoModelo(EMPENA_BASE_MM, escala) / 2;
  const altura = mmNoModelo(EMPENA_ALTURA_MM, escala);
  const base1 = add(m, { x: -t.x * meiaBase, y: -t.y * meiaBase });
  const base2 = add(m, { x: t.x * meiaBase, y: t.y * meiaBase });
  const ponta = add(m, { x: n.x * altura, y: n.y * altura });
  return [{ pts: [base1, ponta, base2], closed: true, ...espessura, color: theme.ink, alpha: 1 }];
}

/** Tolerância (m) para associar trechos `gable` resolvidos à aresta original do contorno. */
const GABLE_TOL = 2e-6;

/**
 * Símbolos de perfil de empena para um telhado resolvido: só desenha sobre os trechos da aresta de empena que
 * sobreviveram à união/corte (em `r.lines`), fundindo trechos adjacentes partidos por uma cumeeira.
 */
export function empenasDoTelhado(r: ResolvedRoof, model: Roof, foot: MultiPolygon, theme: PlanTheme, espessura: Espessura, escala: number): StrokeOp[] {
  const gables = r.lines.filter((ln) => ln.kind === 'gable');
  if (gables.length === 0) return [];
  const kinds = boundaryKindsOf(model);
  const out: StrokeOp[] = [];
  model.boundary.forEach((a, i) => {
    if (kinds[i] !== 'gable') return;
    const c = model.boundary[(i + 1) % model.boundary.length]!;
    const L = dist(a, c);
    if (L < 1e-6) return;
    const u = { x: (c.x - a.x) / L, y: (c.y - a.y) / L };
    const spans: Array<[number, number]> = [];
    for (const ln of gables) {
      if (Math.abs(cross(u, sub(ln.a, a))) > GABLE_TOL || Math.abs(cross(u, sub(ln.b, a))) > GABLE_TOL) continue;
      const ta = dot(sub(ln.a, a), u);
      const tb = dot(sub(ln.b, a), u);
      const lo = Math.max(0, Math.min(ta, tb));
      const hi = Math.min(L, Math.max(ta, tb));
      if (hi - lo > 1e-6) spans.push([lo, hi]);
    }
    if (spans.length === 0) return;
    spans.sort((x, y) => x[0] - y[0]);
    const merged: Array<[number, number]> = [spans[0]!];
    for (let k = 1; k < spans.length; k++) {
      const prev = merged[merged.length - 1]!;
      const cur = spans[k]!;
      if (cur[0] <= prev[1] + 1e-4) prev[1] = Math.max(prev[1], cur[1]);
      else merged.push(cur);
    }
    for (const [lo, hi] of merged) {
      const p = { x: a.x + u.x * lo, y: a.y + u.y * lo };
      const q = { x: a.x + u.x * hi, y: a.y + u.y * hi };
      out.push(...gableSymbolOps(p, q, foot, theme, espessura, escala));
    }
  });
  return out;
}
