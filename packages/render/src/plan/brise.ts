import { briseInterseccaoPlano, brisePecaPoligono, brisePecasMundo, briseResolvido, isBrise, type Id, type Project } from '@hestia/model';
import type { StrokeOp } from './types.ts';
import type { FloorOps } from './floors.ts';
import { mix } from './color.ts';
import { espessuraDeCorte, espessuraDeProjecao, type PlanPaint } from './style.ts';
import type { PlanTheme } from './types.ts';
import { STAIR_DASH } from './stairs.ts';

const COR_FALLBACK = '#b98a58';

/** Desenho em planta do brise: corte das ripas e montantes no plano de corte, mais a projeção das peças fora dele. */
export function briseOps(
  p: Project,
  levelId: Id,
  hidden: ReadonlySet<Id> | undefined,
  theme: PlanTheme,
  dark: boolean,
  paint: PlanPaint,
  cutZ: number | undefined,
  scale = 100,
): FloorOps {
  const out: FloorOps = { fills: [], strokes: [], labels: [] };
  if (!paint.visible) return out;
  const corte = espessuraDeCorte(paint);
  const projecao = espessuraDeProjecao(paint);
  const base = dark ? theme.bg : '#ffffff';
  const cor = paint.color ?? theme.ink;
  const suave = mix(theme.ink, base, 0.55);
  const nivel = p.levels.find((l) => l.id === levelId);
  const zCorte = cutZ ?? (nivel?.elevation ?? 0) + 1.2;
  for (const b of Object.values(p.elements)) {
    if (!isBrise(b) || b.levelId !== levelId || hidden?.has(b.id)) continue;
    const r = briseResolvido(p, b);
    const todas = brisePecasMundo(p, b);
    if (todas.length === 0) continue;
    const cortadas = new Set(briseInterseccaoPlano(p, b, zCorte).map((q) => `${q.tipo}|${q.s0}|${q.t0}|${q.z0}`));
    for (const peca of todas) {
      const chave = `${peca.tipo}|${peca.s0}|${peca.t0}|${peca.z0}`;
      const cortada = cortadas.has(chave);
      const mat = p.materials[peca.materialId];
      if (cortada) {
        const fill = mat?.color ?? (peca.tipo === 'ripa' ? COR_FALLBACK : '#8b9299');
        out.fills.push({ polygons: [[peca.poligono]], color: paint.color ?? fill, alpha: Math.max(0.2, paint.alpha) });
        out.strokes.push({ pts: peca.poligono, closed: true, ...corte, color: cor, alpha: 1 });
      } else {
        out.strokes.push({ pts: peca.poligono, closed: true, ...projecao, color: suave, alpha: 0.45, dash: STAIR_DASH });
      }
    }
    // Eixo do traçado: projeção leve, sempre presente para seleção e leitura da fachada.
    out.strokes.push({ pts: [b.a, b.b], closed: false, ...projecao, color: suave, alpha: 0.55 });
    const label = b.mark || r.type.code || r.type.name;
    if (label) {
      const c = { x: (b.a.x + b.b.x) / 2 + r.n.x * r.afastamento, y: (b.a.y + b.b.y) / 2 + r.n.y * r.afastamento };
      out.labels.push({ at: c, text: label, color: cor, fontPx: 9 * (scale / 100), center: true });
    }
  }
  return out;
}

/** Realce de seleção/hover das peças do brise (contorno reforçado). */
export function briseSelectionOps(
  p: Project,
  levelId: Id,
  selection: readonly Id[],
  hover: Id | null,
  theme: PlanTheme,
  hidden?: ReadonlySet<Id>,
): StrokeOp[] {
  const ids = new Set<Id>([...selection, ...(hover ? [hover] : [])]);
  if (ids.size === 0) return [];
  const out: StrokeOp[] = [];
  for (const id of ids) {
    const b = p.elements[id];
    if (!isBrise(b) || b.levelId !== levelId || hidden?.has(id)) continue;
    for (const peca of brisePecasMundo(p, b)) {
      out.push({ pts: peca.poligono, closed: true, widthPx: selection.includes(id) ? 2.4 : 1.6, color: theme.select, alpha: 0.95 });
    }
    out.push({ pts: [b.a, b.b], closed: false, widthPx: 1.2, color: theme.select, alpha: 0.8 });
  }
  return out;
}

export function briseEixoPoligono(p: Project, b: Parameters<typeof briseResolvido>[1]): { x: number; y: number }[] {
  const r = briseResolvido(p, b);
  return brisePecaPoligono(b, { s0: 0, s1: r.comprimento, t0: r.afastamento - r.secao.espessura / 2, t1: r.afastamento + r.secao.espessura / 2 });
}
