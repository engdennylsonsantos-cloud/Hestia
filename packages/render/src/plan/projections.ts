import { union, type MultiPolygon, type Vec2 } from '@hestia/geom';
import {
  LINE_STYLE_AUTO_COLOR,
  graphicsOf,
  hiddenElementIdsOf,
  lineWeightMm,
  planGraphicsOf,
  planHiddenOf,
  planProjectionsOf,
  projectionSourceValid,
  projectionStyleOf,
  type GraphicsCategory,
  type Id,
  type LineStyle,
  type PlanProjection,
  type Project,
} from '@hestia/model';
import type { Viewport } from '../viewport.ts';
import type { PlanInput } from './build.ts';
import { espessuraDePapel } from './espessura.ts';
import { pedacosDoPadrao } from './lineStyleOps.ts';
import { planViewVisivel } from './planContext.ts';
import { rampFootprint } from './ramps.ts';
import { escadasDoNivel, lajesDoNivel, pisosDoNivel, rampasDoNivel, telhadosDoNivel } from './resolucao.ts';
import { roofFootprint } from './roofs.ts';
import { planFootprint } from './stairs.ts';
import type { PlanOps, PlanProfile, PlanTheme, StrokeOp } from './types.ts';

/**
 * Perfil da planta de ORIGEM de uma projeção: só a geometria do modelo. Cotas, textos, eixos, marcas, etiquetas e
 * ambientes (rótulos e diagonais) ficam na planta de origem, como manda a especificação. As projeções da própria origem
 * também ficam de fora (não encadeiam): o `buildPlanGeometry` as desliga por `projections: 'off'`.
 */
export const MODEL_ONLY_PROFILE: PlanProfile = {
  walls: 'normal',
  openings: true,
  floors: true,
  dimensions: false,
  texts: false,
  detail: false,
  tags: false,
  grids: false,
  sectionMarks: false,
  elevationLines: false,
  rooms: false,
  referenceLines: false,
  underlay: false,
  roofProjection: true,
  stairs: true,
  ramps: true,
  roofs: 'full',
  elementTags: false,
  generic: true,
  ceilings: true,
};

/** Contexto de desenho que a projeção lê da planta que está sendo montada. */
export interface ProjectionContext {
  viewport: Pick<Viewport, 'zoom'>;
  theme: PlanTheme;
  dark: boolean;
  /** Escala da vista atual (a do estilo de linha e dos pesos de papel). */
  scale: number;
  showRoofProjection?: boolean;
  lang?: PlanInput['lang'];
}

/** Traço sem estilo, como sai da planta de origem. */
interface RawStroke {
  pts: Vec2[];
  closed: boolean;
}

interface RawGeometry {
  strokes: RawStroke[];
}

/**
 * Cache da geometria sem estilo por projeto. A planta de origem é resolvida como outra planta (mesmo motor), o que é
 * caro para repetir a cada quadro; a chave inclui o que muda o desenho (origem, conteúdo, tema, detalhe e zoom). O
 * projeto é imutável, então uma edição cria outro objeto e não envelhece o cache.
 */
const cache = new WeakMap<Project, Map<string, RawGeometry>>();
const CACHE_LIMIT = 24;

/** Categoria visível na planta de origem (as substituições de visibilidade da vista). */
function shown(p: Pick<Project, 'levels' | 'planViews' | 'graphics'>, levelId: Id, planId: Id | undefined, c: GraphicsCategory): boolean {
  return planGraphicsOf(p, levelId, planId).overrides[c].visible;
}

/** Ocultos permanentes da planta de origem (Hide in View de elementos e categorias de elementos). */
function hiddenOfSource(p: Project, levelId: Id, planId: Id | undefined): ReadonlySet<Id> | undefined {
  const ids = hiddenElementIdsOf(p, planHiddenOf(p, levelId, planId));
  return ids.length > 0 ? new Set(ids) : undefined;
}

/** Contorno externo da planta de origem: só o anel de fora da união das pegadas visíveis. */
function outlineOf(p: Project, source: PlanProjection['source']): RawStroke[] {
  const ocultos = hiddenOfSource(p, source.levelId, source.planId);
  const view = planViewVisivel(p, source.levelId, source.planId, ocultos);
  const hidden = new Set<Id>([...view.hidden, ...(ocultos ?? [])]);
  const parts: MultiPolygon[] = [];
  if (shown(p, source.levelId, source.planId, 'wall')) for (const c of view.geo.clusters) parts.push(c.silhouette);
  if (shown(p, source.levelId, source.planId, 'floor')) {
    for (const f of pisosDoNivel(p, source.levelId)) if (!hidden.has(f.floorId)) parts.push(f.polygon);
  }
  if (shown(p, source.levelId, source.planId, 'slab')) {
    for (const s of lajesDoNivel(p, source.levelId)) if (!hidden.has(s.slabId)) parts.push(s.polygon);
  }
  if (shown(p, source.levelId, source.planId, 'roof')) {
    for (const r of telhadosDoNivel(p, source.levelId)) if (!hidden.has(r.roofId)) parts.push(roofFootprint(r));
  }
  if (shown(p, source.levelId, source.planId, 'stair')) {
    for (const s of escadasDoNivel(p, source.levelId)) if (!hidden.has(s.id)) parts.push(planFootprint(s));
  }
  if (shown(p, source.levelId, source.planId, 'stair')) {
    for (const r of rampasDoNivel(p, source.levelId)) if (!hidden.has(r.id)) parts.push(rampFootprint(r));
  }
  if (parts.length === 0) return [];
  const unido = union(...parts);
  return unido.flatMap((poly) => {
    const ring = poly[0];
    return ring && ring.length >= 3 ? [{ pts: ring, closed: true }] : [];
  });
}

/** Geometria da origem sem estilo: o contorno externo ou todos os traços visíveis do modelo. */
function rawGeometry(p: Project, proj: PlanProjection, ctx: ProjectionContext, buildSource: (input: PlanInput) => PlanOps): RawGeometry {
  if (proj.content === 'outline') return { strokes: outlineOf(p, proj.source) };
  const ocultos = hiddenOfSource(p, proj.source.levelId, proj.source.planId);
  const input: PlanInput = {
    project: p,
    levelId: proj.source.levelId,
    ...(proj.source.planId === undefined ? {} : { planId: proj.source.planId }),
    resolved: planViewVisivel(p, proj.source.levelId, proj.source.planId, ocultos).geo,
    below: null,
    viewport: { cx: 0, cy: 0, zoom: ctx.viewport.zoom, width: 1, height: 1 },
    theme: ctx.theme,
    dark: ctx.dark,
    selection: [],
    hover: null,
    preview: [],
    inference: null,
    showGrid: false,
    profile: MODEL_ONLY_PROFILE,
    modelOnly: true,
    projections: 'off',
    ...(ctx.showRoofProjection === undefined ? {} : { showRoofProjection: ctx.showRoofProjection }),
    ...(ctx.lang === undefined ? {} : { lang: ctx.lang }),
    ...(ocultos === undefined ? {} : { hidden: ocultos }),
  };
  const ops = buildSource(input);
  return { strokes: ops.strokes.flatMap((s) => (s.pts.length >= 2 ? [{ pts: s.pts, closed: s.closed }] : [])) };
}

/** Geometria da origem, com o cache do quadro. */
function rawGeometryCached(p: Project, proj: PlanProjection, ctx: ProjectionContext, buildSource: (input: PlanInput) => PlanOps): RawGeometry {
  const key = [
    proj.source.levelId,
    proj.source.planId ?? '',
    proj.content,
    ctx.dark ? 'dark' : 'light',
    ctx.viewport.zoom,
    ctx.lang ?? 'pt',
    ctx.showRoofProjection === false ? 'sem-cob' : 'com-cob',
    ctx.theme.ink,
    ctx.theme.inkSoft,
    ctx.theme.underlay,
    ctx.theme.bg,
  ].join('|');
  let byKey = cache.get(p);
  if (!byKey) {
    byKey = new Map();
    cache.set(p, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;
  const out = rawGeometry(p, proj, ctx, buildSource);
  if (byKey.size >= CACHE_LIMIT) byKey.delete(byKey.keys().next().value as string);
  byKey.set(key, out);
  return out;
}

/** Aplica o estilo de linha do projeto a um traço da origem, em peças de papel (tela e prancha iguais). */
function styled(pts: readonly Vec2[], closed: boolean, style: LineStyle, p: Project, ctx: ProjectionContext): StrokeOp[] {
  if (pts.length < 2) return [];
  const mm = lineWeightMm(graphicsOf(p).lineWeights, style.weight, ctx.scale);
  const base = espessuraDePapel(mm, ctx.viewport.zoom, ctx.scale);
  const color = style.color === LINE_STYLE_AUTO_COLOR ? ctx.theme.ink : style.color;
  if (style.pattern === 'solid') return [{ pts: [...pts], closed, ...base, color, alpha: 1 }];
  const loop = closed ? [...pts, pts[0]!] : [...pts];
  return pedacosDoPadrao(loop, style.pattern, ctx.scale / 1000)
    .filter((piece) => piece.length >= 2)
    .map((piece) => ({ pts: piece, closed: false, ...base, color, alpha: 1 }));
}

/**
 * Traços das projeções da planta (issue #64, etapa 1): cada linha da lista desenha a planta de origem escolhida, só com
 * linhas e no estilo de linha do projeto. A origem é resolvida pelo mesmo motor da planta (`buildSource`); as projeções
 * da origem não entram (sem encadeamento) e as anotações ficam lá.
 */
export function projectionStrokes(
  p: Project,
  levelId: Id,
  planId: Id | undefined,
  ctx: ProjectionContext,
  buildSource: (input: PlanInput) => PlanOps,
): StrokeOp[] {
  const list = planProjectionsOf(p, levelId, planId).filter((proj) => projectionSourceValid(p, proj.source));
  if (list.length === 0) return [];
  const out: StrokeOp[] = [];
  for (const proj of list) {
    const style = projectionStyleOf(p, proj.styleId);
    const raw = rawGeometryCached(p, proj, ctx, buildSource);
    for (const s of raw.strokes) out.push(...styled(s.pts, s.closed, style, p, ctx));
  }
  return out;
}
