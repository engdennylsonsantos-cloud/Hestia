import type { Vec2 } from '@hestia/geom';
import {
  LINE_STYLE_AUTO_COLOR,
  detailLineLabelPlacement,
  detailLineLength,
  detailLineLengthText,
  detailLinePoints,
  detailLineShowsLength,
  graphicsOf,
  lineLabelSpec,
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
/** Altura da caixa do texto em relação ao corpo da fonte (entrelinha). */
const CAIXA_ALTURA = 1.2;
/** Folga extra a 45°, em corpo de fonte. */
const INCLINACAO_FOLGA = 0.3;

/**
 * Distância (m) do meio da linha ao centro do texto, ao longo da normal "para cima" do texto. A caixa do texto gira com a
 * linha: a normal é o eixo da altura da caixa, então o centro fica a meia altura mais o afastamento. Em inclinação o texto
 * girado parece colado à linha (o olho mede a folga na vertical e as pontas da caixa avançam sobre ela): soma-se uma folga
 * que cresce com a inclinação (zero na horizontal e na vertical, máxima a 45°), medida em corpo de fonte.
 */
export function lengthLabelOffsetM(spec: { textMm: number; offsetMm: number }, rotationDeg: number, scale: number): number {
  const inclinacao = Math.abs(Math.sin((2 * rotationDeg * Math.PI) / 180));
  return ((spec.textMm * CAIXA_ALTURA) / 2 + spec.offsetMm + spec.textMm * INCLINACAO_FOLGA * inclinacao) * (scale / 1000);
}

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
    const spec = lineLabelSpec(p, style);
    const text = detailLineLengthText(line, unitsOf(p), style);
    const off = lengthLabelOffsetM(spec, place.rotation, scale);
    const at = { x: place.mid.x + place.up.x * off, y: place.mid.y + place.up.y * off };
    const label: LabelOp = { ...noteLabel(at, text, spec.textMm, scale, place.rotation), color };
    if (spec.font) label.fontFamily = spec.font;
    labels.push(label);
  }
  return { strokes, labels };
}
