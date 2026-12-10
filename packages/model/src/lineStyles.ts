import { len, sub, type Vec2 } from '@hestia/geom';
import { detailLinePoints, detailLineLength } from './detailLineGeom.ts';
import type { DetailLine, Id, Project } from './types.ts';
import { unitsOf, type ResolvedUnits } from './units.ts';
import { formatQuantity } from './unitsFormat.ts';
import { t, type Lang } from './i18n.ts';
import { dimensionStyleOf } from './dimensionStyle.ts';

/** Padrão de traço do estilo de linha; comprimentos em mm de papel (ver `LINE_PATTERN_CYCLES`). */
export type LineStylePattern = 'solid' | 'dashed' | 'dash-dot' | 'dotted' | 'hidden';
export const LINE_STYLE_PATTERNS: readonly LineStylePattern[] = ['solid', 'dashed', 'dash-dot', 'dotted', 'hidden'];

/** Cor "automática": a tinta do tema da vista (preto no papel, claro no tema escuro). */
export const LINE_STYLE_AUTO_COLOR = 'auto';
/** Cor que o seletor propõe ao sair do modo automático. */
export const LINE_STYLE_PICKER_DEFAULT = '#444444';

/**
 * Estilo de linha do projeto (Revit: Line Styles). `weight` é o peso 1–16 da tabela de espessuras do projeto (escala com a
 * vista); `color` é `#rrggbb` ou `auto` (tinta do tema); `showLength` liga o rótulo de comprimento por padrão.
 */
export interface LineStyle {
  id: Id;
  name: string;
  weight: number;
  color: string;
  pattern: LineStylePattern;
  showLength?: boolean;
  /** Texto do comprimento, configurado como o de uma cota; campo ausente = herda do estilo de cotas e das unidades do projeto. */
  /** Altura do texto em mm de papel. */
  textMm?: number;
  /** Unidade do valor; ausente = a das unidades do projeto. */
  unit?: 'm' | 'cm' | 'mm';
  /** Casas decimais do valor; ausente = as das unidades do projeto. */
  precision?: 0 | 1 | 2 | 3;
  prefix?: string;
  suffix?: string;
  /** Afastamento entre a linha e o texto, em mm de papel (padrão `LINE_LABEL_OFFSET_MM`). */
  textOffsetMm?: number;
  /** Fonte do texto; ausente = a do estilo de cotas do projeto. */
  font?: string;
}

/** Afastamento padrão entre a linha e o texto do comprimento (mm de papel). */
export const LINE_LABEL_OFFSET_MM = 0.8;
export const LINE_STYLE_TEXT_MAX = 12;
export const LINE_STYLE_UNITS: readonly NonNullable<LineStyle['unit']>[] = ['m', 'cm', 'mm'];

export const LINE_STYLE_FINA = 'ls_fina';
export const LINE_STYLE_OCULTA = 'ls_oculta';
export const LINE_STYLE_DEMOLIR = 'ls_demolir';
/** Estilo embutido da linha predefinida de projeção entre plantas (acima do corte). */
export const LINE_STYLE_PROJECAO = 'ls_projecao';

/** Os nove estilos embutidos. Ids estáveis: arquivos antigos (`DetailLine.style`) migram para eles. */
export const LINE_STYLES_DEFAULT: readonly LineStyle[] = [
  { id: LINE_STYLE_FINA, name: 'Fina', weight: 1, color: LINE_STYLE_AUTO_COLOR, pattern: 'solid' },
  { id: 'ls_media', name: 'Média', weight: 3, color: LINE_STYLE_AUTO_COLOR, pattern: 'solid' },
  { id: 'ls_grossa', name: 'Grossa', weight: 6, color: LINE_STYLE_AUTO_COLOR, pattern: 'solid' },
  { id: LINE_STYLE_OCULTA, name: 'Oculta', weight: 1, color: LINE_STYLE_AUTO_COLOR, pattern: 'dashed' },
  { id: 'ls_eixo', name: 'Eixo', weight: 1, color: '#c0392b', pattern: 'dash-dot' },
  { id: LINE_STYLE_PROJECAO, name: 'Projeção acima', weight: 1, color: '#7f8c8d', pattern: 'hidden' },
  { id: LINE_STYLE_DEMOLIR, name: 'Demolir', weight: 1, color: LINE_STYLE_AUTO_COLOR, pattern: 'dotted' },
  { id: 'ls_lote', name: 'Limite de lote', weight: 2, color: '#8e44ad', pattern: 'dash-dot' },
  { id: 'ls_medida', name: 'Medida', weight: 1, color: LINE_STYLE_AUTO_COLOR, pattern: 'solid', showLength: true },
];

/** Nomes dos estilos embutidos por idioma (o nome gravado no projeto vale depois de editado). */
const NOMES: Record<string, Record<Lang, string>> = {
  ls_fina: { pt: 'Fina', en: 'Thin', es: 'Fina', de: 'Fein', fr: 'Fine', it: 'Sottile', pl: 'Cienka' },
  ls_media: { pt: 'Média', en: 'Medium', es: 'Media', de: 'Mittel', fr: 'Moyenne', it: 'Media', pl: 'Średnia' },
  ls_grossa: { pt: 'Grossa', en: 'Wide', es: 'Gruesa', de: 'Breit', fr: 'Épaisse', it: 'Spessa', pl: 'Gruba' },
  ls_oculta: { pt: 'Oculta', en: 'Hidden', es: 'Oculta', de: 'Verdeckt', fr: 'Cachée', it: 'Nascosta', pl: 'Ukryta' },
  ls_eixo: { pt: 'Eixo', en: 'Axis', es: 'Eje', de: 'Achse', fr: 'Axe', it: 'Asse', pl: 'Oś' },
  ls_projecao: { pt: 'Projeção acima', en: 'Overhead', es: 'Proyección superior', de: 'Darüberliegend', fr: 'Projection au-dessus', it: 'Proiezione sopra', pl: 'Rzut powyżej' },
  ls_demolir: { pt: 'Demolir', en: 'Demolish', es: 'Demoler', de: 'Abbruch', fr: 'Démolir', it: 'Demolire', pl: 'Rozbiórka' },
  ls_lote: { pt: 'Limite de lote', en: 'Lot line', es: 'Límite de lote', de: 'Grundstücksgrenze', fr: 'Limite de lot', it: 'Confine del lotto', pl: 'Granica działki' },
  ls_medida: { pt: 'Medida', en: 'Dimension', es: 'Medida', de: 'Maß', fr: 'Mesure', it: 'Misura', pl: 'Wymiar' },
};

/** Estilos embutidos com o nome no idioma dado (usados para semear o projeto na primeira edição). */
export function lineStylesDefault(lang: Lang = 'pt'): LineStyle[] {
  return LINE_STYLES_DEFAULT.map((s) => ({ ...s, name: NOMES[s.id]?.[lang] ?? s.name }));
}

/** Estilos do projeto: os gravados, ou os embutidos enquanto o projeto nunca os editou. */
export function lineStylesOf(p: Pick<Project, 'lineStyles'>): readonly LineStyle[] {
  return p.lineStyles?.length ? p.lineStyles : LINE_STYLES_DEFAULT;
}

/** Id do estilo que um arquivo antigo (`style` solid/dashed/dotted) quer dizer: continuo = Fina, tracejado = Oculta, pontilhado = Demolir. */
export function legacyLineStyleId(style: DetailLine['style']): Id {
  return style === 'dashed' ? LINE_STYLE_OCULTA : style === 'dotted' ? LINE_STYLE_DEMOLIR : LINE_STYLE_FINA;
}

/** Id do estilo da linha: o gravado ou, em linha de arquivo antigo, o equivalente ao `style` de antes. */
export function detailLineStyleId(line: Pick<DetailLine, 'styleId' | 'style'>): Id {
  return line.styleId ?? legacyLineStyleId(line.style);
}

/** Estilo efetivo da linha; se o id não existe mais, cai em Fina (ou no primeiro estilo do projeto). */
export function lineStyleFor(p: Pick<Project, 'lineStyles'>, line: Pick<DetailLine, 'styleId' | 'style'>): LineStyle {
  const all = lineStylesOf(p);
  const id = detailLineStyleId(line);
  return all.find((s) => s.id === id) ?? all.find((s) => s.id === LINE_STYLE_FINA) ?? all[0]!;
}

/** O rótulo de comprimento aparece? O ajuste da linha manda; sem ele vale o do estilo. */
export function detailLineShowsLength(line: Pick<DetailLine, 'showLength'>, style: Pick<LineStyle, 'showLength'>): boolean {
  return line.showLength ?? style.showLength ?? false;
}

/**
 * Texto do comprimento (arco = comprimento do arco). Sem `style`, usa as unidades e casas do projeto; com ele, valem a
 * unidade, as casas, o prefixo e o sufixo do tipo (o sufixo substitui a unidade, como na cota).
 */
export function detailLineLengthText(line: DetailLine, units: ResolvedUnits, style?: Pick<LineStyle, 'unit' | 'precision' | 'prefix' | 'suffix'>): string {
  const suffix = style?.suffix ?? '';
  const text = formatQuantity(units, 'length', detailLineLength(line), {
    ...(style?.unit ? { unit: style.unit } : {}),
    ...(style?.precision !== undefined ? { decimals: style.precision } : {}),
    withUnit: !suffix,
  });
  return `${style?.prefix ?? ''}${text}${suffix}`;
}

export interface LineLabelSpec { textMm: number; font: string; offsetMm: number }

/** Tamanho, fonte e afastamento do texto: os do tipo, ou os do estilo de cotas do projeto. */
export function lineLabelSpec(p: Pick<Project, 'settings'>, style: Pick<LineStyle, 'textMm' | 'font' | 'textOffsetMm'>): LineLabelSpec {
  const dim = dimensionStyleOf(p.settings);
  return { textMm: style.textMm ?? dim.textHeight, font: style.font ?? dim.font, offsetMm: style.textOffsetMm ?? LINE_LABEL_OFFSET_MM };
}

/** Conveniência: texto do comprimento com as unidades do projeto. */
export const detailLineLengthTextOf = (p: Pick<Project, 'settings'>, line: DetailLine, lang: Lang = 'pt'): string =>
  detailLineLengthText(line, unitsOf(p, lang));

export interface DetailLineLabelPlacement {
  /** Meio da linha (ao longo do comprimento, também no arco), sem afastamento. */
  mid: Vec2;
  /** Ângulo do texto em graus, sempre legível (−90 < θ ≤ 90): nunca de cabeça para baixo. */
  rotation: number;
  /** Vetor unitário "para cima" do texto (normal à esquerda da direção legível). */
  up: Vec2;
}

/** Ponto da polilinha a `d` de distância do início (limitado às pontas). */
function pontoAoLongo(pts: readonly Vec2[], d: number): Vec2 {
  let rest = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const l = len(sub(b, a));
    if (rest <= l || i === pts.length - 1) {
      const f = l > 1e-12 ? Math.min(1, rest / l) : 0;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    rest -= l;
  }
  return pts[pts.length - 1]!;
}

/**
 * Ponto do meio e rotação legível do rótulo de comprimento. No arco, o meio do comprimento e a tangente de lá (corda
 * de 10% do comprimento centrada no meio, para não herdar a faceta do polígono que aproxima o arco).
 */
export function detailLineLabelPlacement(line: DetailLine): DetailLineLabelPlacement {
  const pts = detailLinePoints(line);
  const total = pts.slice(1).reduce((s, q, i) => s + len(sub(q, pts[i]!)), 0);
  const mid = pontoAoLongo(pts, total / 2);
  const antes = pontoAoLongo(pts, total * 0.45);
  const depois = pontoAoLongo(pts, total * 0.55);
  const dir = len(sub(depois, antes)) > 1e-12 ? sub(depois, antes) : { x: 1, y: 0 };
  let rotation = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  if (rotation > 90) rotation -= 180;
  if (rotation <= -90) rotation += 180;
  const rad = (rotation * Math.PI) / 180;
  return { mid, rotation, up: { x: -Math.sin(rad), y: Math.cos(rad) } };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Problemas do estilo (lista vazia = válido). */
export function lineStyleIssues(s: LineStyle, lang: Lang = 'pt'): string[] {
  const out: string[] = [];
  if (!s.id) out.push(t(lang, 'md_ls_id'));
  if (!s.name || !s.name.trim()) out.push(t(lang, 'md_ls_name'));
  if (!Number.isInteger(s.weight) || s.weight < 1 || s.weight > 16) out.push(t(lang, 'md_ls_weight'));
  if (s.color !== LINE_STYLE_AUTO_COLOR && !HEX.test(s.color)) out.push(t(lang, 'md_ls_color'));
  if (!LINE_STYLE_PATTERNS.includes(s.pattern)) out.push(t(lang, 'md_ls_pattern'));
  const num = (v: unknown, lo: number, hi: number): boolean => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v > lo && v <= hi);
  if (!num(s.textMm, 0, 12) || (s.textOffsetMm !== undefined && !(Number.isFinite(s.textOffsetMm) && s.textOffsetMm >= 0 && s.textOffsetMm <= 20))) out.push(t(lang, 'md_ls_text'));
  if (s.unit !== undefined && !LINE_STYLE_UNITS.includes(s.unit)) out.push(t(lang, 'md_ls_text'));
  if (s.precision !== undefined && ![0, 1, 2, 3].includes(s.precision)) out.push(t(lang, 'md_ls_text'));
  if ((s.prefix?.length ?? 0) > LINE_STYLE_TEXT_MAX || (s.suffix?.length ?? 0) > LINE_STYLE_TEXT_MAX || (s.font?.length ?? 0) > 120) out.push(t(lang, 'md_ls_text'));
  return out;
}
