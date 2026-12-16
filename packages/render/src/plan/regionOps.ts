import type { MultiPolygon, Vec2 } from '@hestia/geom';
import {
  LINE_STYLE_AUTO_COLOR,
  detailRegionLabelPoint,
  detailRegionLabelText,
  filledRegionTypeFor,
  graphicsOf,
  lineStyleFor,
  lineWeightMm,
  type DetailRegion,
  type FilledRegionType,
  type Project,
} from '@hestia/model';
import type { Lang } from '../i18n.ts';
import { espessuraVezes } from './espessura.ts';
import { pedacosDoPadrao } from './lineStyleOps.ts';
import { noteLabel } from './tags.ts';
import type { Espessura, FillOp, LabelOp, StrokeOp } from './types.ts';

/** Espessura do ponto da hachura da região, em mm de papel (a mesma da prancha). */
const PONTO_MM = 0.3;

export interface RegionOpsInput {
  p: Project;
  region: DetailRegion;
  /** Denominador da escala da vista (100 = 1:100). */
  scale: number;
  /** Espessura de projeção da categoria na vista: dá a relação px/mm do zoom corrente. */
  projecao: Espessura;
  ink: string;
  select: string;
  selected: boolean;
  /** Cor do papel (fundo "Máscara"). */
  paper: string;
  lang?: Lang;
}

export interface RegionOps {
  fills: FillOp[];
  strokes: StrokeOp[];
  labels: LabelOp[];
}

/** Cor do tipo: `'auto'` é a tinta da vista. */
const colorOf = (c: string, ink: string): string => (c === LINE_STYLE_AUTO_COLOR ? ink : c);

/** Anéis da região (externo e furos), cada um com o primeiro ponto repetido no fim para fechar o traço. */
const ringsOf = (r: Pick<DetailRegion, 'boundary' | 'holes'>): Vec2[][] => [r.boundary, ...(r.holes ?? [])].filter((x) => x.length >= 3);

/** Preenchimento de fundo e hachura do tipo (fundo primeiro; a hachura vai em cima). */
function fillsOf(type: FilledRegionType, polygons: MultiPolygon, ink: string, scale: number, paper: string): FillOp[] {
  const out: FillOp[] = [];
  if (type.background !== null && type.hatch !== 'solid') {
    const color = type.background === 'paper' ? paper : type.background;
    out.push({ polygons, color, alpha: type.backgroundOpacity });
  }
  if (type.hatch === 'solid') {
    out.push({ polygons, color: colorOf(type.hatchColor, ink), alpha: type.backgroundOpacity });
  } else if (type.hatch !== 'none') {
    // Preenchimento transparente (alfa 0) com a hachura em mm de papel: passo, espessura e ângulo vêm do tipo.
    out.push({
      polygons,
      color: '#000000',
      alpha: 0,
      hatch: {
        kind: type.hatch,
        color: colorOf(type.hatchColor, ink),
        alpha: 1,
        papel: { pitchMm: type.hatchSpacingMm, lineMm: type.hatchLineMm, dotMm: PONTO_MM, escala: scale },
        ...(type.hatchAngleDeg !== 0 ? { angulo: type.hatchAngleDeg } : {}),
      },
    });
  }
  return out;
}

/** Contorno da região com o estilo de linha do tipo (padrão, peso e cor); seleção engrossa e usa a cor de seleção. */
function borderOf(i: RegionOpsInput, type: FilledRegionType): StrokeOp[] {
  const { p, scale, projecao, selected } = i;
  if (type.borderStyleId === null && !selected) return [];
  const style = lineStyleFor(p, { styleId: type.borderStyleId ?? undefined });
  const mmM = scale / 1000;
  const mm = lineWeightMm(graphicsOf(p).lineWeights, style.weight, scale);
  const base: Espessura = projecao.papel && projecao.papel.mm > 0 ? { widthPx: Math.max(1, (projecao.widthPx * mm) / projecao.papel.mm), papel: { mm, escala: scale } } : { widthPx: Math.max(1, mm * 4) };
  const esp: Espessura = selected ? espessuraVezes(base, 1.7) : base;
  const color = selected ? i.select : style.color === LINE_STYLE_AUTO_COLOR ? i.ink : style.color;
  const pattern = type.borderStyleId === null ? 'solid' : style.pattern;
  const out: StrokeOp[] = [];
  for (const ring of ringsOf(i.region)) {
    const pts = [...ring, ring[0]!];
    for (const piece of pedacosDoPadrao(pts, pattern, mmM)) {
      if (piece.length < 2) continue;
      const closed = pattern === 'solid';
      out.push({ pts: closed ? ring : piece, closed, ...esp, color, alpha: 1 });
    }
  }
  return out;
}

/**
 * Desenho da região preenchida pelo seu tipo: fundo (cor, papel ou transparente), hachura em mm de papel com ângulo,
 * contorno pelo estilo de linha e rótulo (nome e/ou área) no centro livre. `atras` (posição "atrás do modelo") vai para
 * a lista que `build.ts` desenha antes do modelo. A Máscara (fundo `'paper'`) sem furos vira o polígono de máscara da
 * camada de rótulos, que cobre também os traços do modelo; com furos ou atrás do modelo vira preenchimento comum.
 */
export function filledRegionOps(i: RegionOpsInput): { frente: RegionOps; atras: RegionOps } {
  const { p, region, scale, ink } = i;
  // Região de arquivo antigo sem cor nem tipo: continua no amarelo translúcido de sempre (não no tipo padrão novo).
  const type = filledRegionTypeFor(p, region.typeId || region.mask || region.color !== undefined ? region : { ...region, color: '#f5d782' });
  const back = region.position === 'back';
  const polygons: MultiPolygon = [ringsOf(region)];
  const frente: RegionOps = { fills: [], strokes: [], labels: [] };
  const atras: RegionOps = { fills: [], strokes: [], labels: [] };
  const dest = back ? atras : frente;
  const mascara = type.background === 'paper' && !back && !(region.holes?.length);
  if (mascara) {
    frente.labels.push({ at: region.boundary[0]!, text: '', maskBoundary: region.boundary, maskColor: i.paper, maskBorderColor: type.borderStyleId === null ? 'none' : i.selected ? i.select : ink });
    dest.fills.push(...fillsOf({ ...type, background: null }, polygons, ink, scale, i.paper));
  } else {
    dest.fills.push(...fillsOf(type, polygons, ink, scale, i.paper));
  }
  // O contorno da Máscara já sai no polígono de máscara; a seleção, porém, sempre ganha o traço de realce.
  dest.strokes.push(...(mascara && !i.selected ? [] : borderOf(i, type)));
  const text = detailRegionLabelText(p, region, i.lang ?? 'pt');
  if (text) {
    const at = detailRegionLabelPoint(region);
    dest.labels.push({ ...noteLabel(at, text, type.labelHeightMm, scale, 0), center: true, whiteSpace: 'pre-wrap', color: i.selected ? i.select : ink });
  }
  return { frente, atras };
}
