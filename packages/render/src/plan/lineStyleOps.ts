import type { Vec2 } from '@hestia/geom';
import {
  DIM_TEXT_MM,
  LINE_STYLE_AUTO_COLOR,
  detailLineLabelPlacement,
  detailLineLength,
  detailLineLengthText,
  detailLinePoints,
  detailLineShowsLength,
  graphicsOf,
  lineStyleFor,
  lineWeightMm,
  unitsOf,
  type DetailLine,
  type LineStylePattern,
  type Project,
} from '@hestia/model';
import { espessuraVezes } from './espessura.ts';
import { comprimento, trecho } from './grids.ts';
import { noteLabel } from './tags.ts';
import type { Espessura, LabelOp, StrokeOp } from './types.ts';

/**
 * Ciclo do padrão em mm de papel: comprimentos alternados traço, vão, traço, vão... (índices pares desenham). O padrão
 * mede o papel, então tem o mesmo tamanho em qualquer escala e zoom.
 */
export const LINE_PATTERN_CYCLES: Record<Exclude<LineStylePattern, 'solid'>, readonly number[]> = {
  dashed: [4, 2],
  hidden: [2, 1.2],
  dotted: [0.5, 1.4],
  'dash-dot': [6, 1.4, 0.5, 1.4],
};

/** Teto de pedaços por linha: acima disso a linha sai contínua, para não virar milhares de operações. */
const MAX_PEDACOS = 4000;
/** Folga entre o rótulo de comprimento e a linha, em mm de papel. */
export const LENGTH_LABEL_GAP_MM = 0.8;

/** Pedaços desenhados do padrão ao longo da polilinha; `solid` (ou excesso de pedaços) devolve a polilinha inteira. */
export function pedacosDoPadrao(pts: readonly Vec2[], pattern: LineStylePattern, mmM: number): Vec2[][] {
  const total = comprimento(pts);
  if (pattern === 'solid' || total <= 0) return [[...pts]];
  const ciclo = LINE_PATTERN_CYCLES[pattern];
  const passo = ciclo.reduce((x, y) => x + y, 0) * mmM;
  if (passo <= 0 || (total / passo) * (ciclo.length / 2) > MAX_PEDACOS) return [[...pts]];
  const out: Vec2[][] = [];
  let s = 0;
  for (let i = 0; s < total; i++) {
    const l = ciclo[i % ciclo.length]! * mmM;
    if (i % 2 === 0) {
      const piece = trecho(pts, s, Math.min(total, s + l));
      if (piece.length >= 2) out.push(piece);
    }
    s += l;
  }
  return out;
}

export interface DetailLineOpsInput {
  p: Project;
  line: DetailLine;
  scale: number;
  /** Espessura de projeção da categoria na vista: dá a relação px/mm do zoom corrente. */
  projecao: Espessura;
  ink: string;
  select: string;
  selected: boolean;
}

/** Traços (padrão, peso e cor do estilo) e o rótulo de comprimento, se ligado, de uma linha de detalhe. */
export function detailLineStyledOps(i: DetailLineOpsInput): { strokes: StrokeOp[]; labels: LabelOp[] } {
  const { p, line, scale, projecao, selected } = i;
  const style = lineStyleFor(p, line);
  const mmM = scale / 1000;
  const mm = lineWeightMm(graphicsOf(p).lineWeights, style.weight, scale);
  // Largura em px no zoom de construção: a razão px/mm da projeção da categoria (a GPU refaz pelo `papel`).
  const base: Espessura = projecao.papel && projecao.papel.mm > 0 ? { widthPx: Math.max(1, (projecao.widthPx * mm) / projecao.papel.mm), papel: { mm, escala: scale } } : { widthPx: Math.max(1, mm * 4) };
  const esp: Espessura = selected ? espessuraVezes(base, 1.7) : base;
  const color = selected ? i.select : style.color === LINE_STYLE_AUTO_COLOR ? i.ink : style.color;
  const strokes: StrokeOp[] = pedacosDoPadrao(detailLinePoints(line), style.pattern, mmM)
    .filter((pc) => pc.length >= 2)
    .map((pc): StrokeOp => ({ pts: pc, closed: false, ...esp, color, alpha: 1 }));
  const labels: LabelOp[] = [];
  if (detailLineShowsLength(line, style) && detailLineLength(line) > 1e-6) {
    const place = detailLineLabelPlacement(line);
    const off = (LENGTH_LABEL_GAP_MM + DIM_TEXT_MM / 2) * mmM;
    const at = { x: place.mid.x + place.up.x * off, y: place.mid.y + place.up.y * off };
    labels.push({ ...noteLabel(at, detailLineLengthText(line, unitsOf(p)), DIM_TEXT_MM, scale, place.rotation), color });
  }
  return { strokes, labels };
}
