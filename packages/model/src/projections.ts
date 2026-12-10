import type { Command } from './commands.ts';
import { disciplinasDoProjeto } from './disciplineProfile.ts';
import { LINE_STYLE_FINA, LINE_STYLE_PROJECAO, lineStylesOf, type LineStyle } from './lineStyles.ts';
import { t, type Lang } from './i18n.ts';
import { planViewFor } from './graphics.ts';
import { planOf, planViewsOfLevel } from './planView.ts';
import type { Id, Level, Project } from './types.ts';

/**
 * Projeções entre plantas (issue #64, primeira parte): uma planta de piso pode desenhar, só como LINHAS, o que está
 * visível em outra planta do projeto. A lista fica na própria planta (o nível na planta padrão, a `PlanView` na de
 * disciplina). Opcional: ausente ou vazia = nenhuma projeção, e a planta desenha exatamente como antes. O usuário liga
 * a projeção adicionando uma linha; a linha sugerida (planta do nível acima, contorno externo, tracejada) é só o ponto
 * de partida desse passo. Campos opcionais e aditivos: arquivo antigo abre sem projeções.
 */

/** O que trazer da planta de origem. */
export type ProjectionContent = 'all' | 'outline';
export const PROJECTION_CONTENTS: readonly ProjectionContent[] = ['all', 'outline'];

/** Planta de origem: o nível (planta padrão) ou uma planta de disciplina do nível (`planId`). */
export interface ProjectionSource {
  levelId: Id;
  planId?: Id;
}

/** Linha da lista de projeções da planta. */
export interface PlanProjection {
  id: Id;
  source: ProjectionSource;
  content: ProjectionContent;
  /** Estilo de linha do projeto (`LineStyle.id`); desconhecido cai no primeiro estilo na leitura. */
  styleId: Id;
}

/** Id estável da linha sugerida ao ligar a projeção (planta do nível acima, contorno externo). */
export const PROJECTION_DEFAULT_ID = 'proj_default';

/** Item da lista de origens do seletor, com o que a interface precisa para agrupar por disciplina. */
export interface ProjectionSourceOption extends ProjectionSource {
  discipline: string;
  levelName: string;
  planName: string;
  elevation: number;
  /** Verdadeiro na planta padrão do nível; falso numa planta adicional. */
  isDefaultPlan: boolean;
}

/** Chave serializável da origem (para listas de interface). */
export function projectionSourceKey(source: ProjectionSource): string {
  return JSON.stringify([source.levelId, source.planId ?? null]);
}

/** Origem a partir da chave de `projectionSourceKey`; chave inválida devolve null. */
export function projectionSourceFromKey(key: string): ProjectionSource | null {
  try {
    const raw = JSON.parse(key) as unknown;
    if (!Array.isArray(raw) || raw.length !== 2) return null;
    const levelId = raw[0];
    const planId = raw[1];
    if (typeof levelId !== 'string' || !levelId) return null;
    if (planId !== null && (typeof planId !== 'string' || !planId)) return null;
    return { levelId, ...(planId === null ? {} : { planId }) };
  } catch {
    return null;
  }
}

/** A origem existe no projeto? (nível e planta adicional do MESMO nível). */
export function projectionSourceValid(p: Pick<Project, 'levels'> & Partial<Pick<Project, 'planViews'>>, source: ProjectionSource | undefined): source is ProjectionSource {
  if (!source || typeof source.levelId !== 'string' || !source.levelId) return false;
  if (!p.levels.some((l) => l.id === source.levelId)) return false;
  if (source.planId === undefined) return true;
  return planViewFor(p, source.levelId, source.planId) !== undefined;
}

/** Estilo efetivo da projeção; id desconhecido cai em Fina (ou no primeiro estilo do projeto), como nas linhas de detalhe. */
export function projectionStyleOf(p: Pick<Project, 'lineStyles'>, styleId: Id): LineStyle {
  const all = lineStylesOf(p);
  return all.find((s) => s.id === styleId) ?? all.find((s) => s.id === LINE_STYLE_FINA) ?? all[0]!;
}

/** Nível imediatamente acima do nível dado, na ordem do projeto (a lista vai do mais baixo ao mais alto). */
function levelAbove(p: Pick<Project, 'levels'>, levelId: Id): Level | undefined {
  const idx = p.levels.findIndex((l) => l.id === levelId);
  return idx >= 0 && idx + 1 < p.levels.length ? p.levels[idx + 1] : undefined;
}

/**
 * Linha sugerida ao ligar a projeção: a planta do nível acima, contorno externo, no estilo de projeção do projeto. Numa
 * planta de disciplina, usa a planta de mesma disciplina do nível acima quando existe; sem ela, a planta padrão do nível
 * acima. Sem nível acima, não há sugestão. Não entra no desenho por si só: só vale quando gravada na lista.
 */
export function defaultPlanProjection(
  p: Pick<Project, 'levels'> & Partial<Pick<Project, 'planViews'>>,
  levelId: Id,
  planId?: Id,
): PlanProjection | undefined {
  const above = levelAbove(p, levelId);
  if (!above) return undefined;
  const atual = planViewFor(p, levelId, planId);
  const mesmaDisciplina = atual ? planViewsOfLevel(p, above.id).find((v) => v.discipline === atual.discipline) : undefined;
  const source: ProjectionSource = mesmaDisciplina ? { levelId: above.id, planId: mesmaDisciplina.id } : { levelId: above.id };
  return { id: PROJECTION_DEFAULT_ID, source, content: 'outline', styleId: LINE_STYLE_PROJECAO };
}

/** Lista GRAVADA da planta (undefined = nunca ligada; [] = sem projeções). */
export function storedPlanProjections(p: Pick<Project, 'levels'> & Partial<Pick<Project, 'planViews'>>, levelId: Id, planId?: Id): PlanProjection[] | undefined {
  const pv = planViewFor(p, levelId, planId);
  if (pv) return pv.projections;
  return p.levels.find((l) => l.id === levelId)?.projections;
}

/** Lista efetiva da planta: as linhas gravadas, sem as origens que não existem mais; ausente = nenhuma. */
export function planProjectionsOf(p: Pick<Project, 'levels'> & Partial<Pick<Project, 'planViews'>>, levelId: Id, planId?: Id): PlanProjection[] {
  const stored = storedPlanProjections(p, levelId, planId);
  return stored ? stored.filter((x) => projectionSourceValid(p, x.source)) : [];
}

/** Todas as listas GRAVADAS do projeto (para o uso dos estilos de linha). */
export function storedProjectionLists(p: Partial<Pick<Project, 'levels' | 'planViews'>>): PlanProjection[][] {
  const out = (p.levels ?? []).flatMap((l) => (l.projections ? [l.projections] : []));
  for (const pv of p.planViews ?? []) if (pv.projections) out.push(pv.projections);
  return out;
}

/**
 * Origens possíveis, organizadas por disciplina e, dentro dela, por nível e planta (a padrão antes das adicionais).
 * A ordem das disciplinas é a do projeto (`disciplinasDoProjeto`); a dos níveis é a ordem de `Project.levels`.
 */
export function projectionSourcesOf(p: Pick<Project, 'levels'> & Partial<Pick<Project, 'planViews' | 'disciplines'>>): ProjectionSourceOption[] {
  const order = new Map(disciplinasDoProjeto(p).map((d, i): [string, number] => [d.id, i]));
  const out: ProjectionSourceOption[] = [];
  for (const level of p.levels) {
    const disc = planOf(p, level.id).discipline;
    out.push({ levelId: level.id, discipline: disc, levelName: level.name, planName: level.name, elevation: level.elevation, isDefaultPlan: true });
    for (const pv of planViewsOfLevel(p, level.id)) {
      out.push({ levelId: level.id, planId: pv.id, discipline: pv.discipline, levelName: level.name, planName: pv.name, elevation: level.elevation, isDefaultPlan: false });
    }
  }
  const rank = (d: string): number => order.get(d) ?? Number.MAX_SAFE_INTEGER;
  const levelIndex = new Map(p.levels.map((l, i): [string, number] => [l.id, i]));
  return out.sort((a, b) =>
    rank(a.discipline) - rank(b.discipline)
    || (levelIndex.get(a.levelId) ?? 0) - (levelIndex.get(b.levelId) ?? 0)
    || Number(b.isDefaultPlan) - Number(a.isDefaultPlan)
    || a.planName.localeCompare(b.planName),
  );
}

/** Copia uma lista normalizando os valores graváveis: origens inexistentes, conteúdo ou estilo inválidos saem. */
export function normalizePlanProjections(
  p: Pick<Project, 'levels'> & Partial<Pick<Project, 'planViews'>>,
  list: readonly PlanProjection[],
): PlanProjection[] {
  const out: PlanProjection[] = [];
  for (const x of list) {
    if (!x || typeof x.id !== 'string' || !x.id) continue;
    if (x.content !== 'all' && x.content !== 'outline') continue;
    if (typeof x.styleId !== 'string' || !x.styleId) continue;
    if (!projectionSourceValid(p, x.source)) continue;
    out.push({
      id: x.id,
      source: { levelId: x.source.levelId, ...(x.source.planId === undefined ? {} : { planId: x.source.planId }) },
      content: x.content,
      styleId: x.styleId,
    });
  }
  return out;
}

/** Comando das projeções (fora do `switch` grande de `commands.ts`, como as plantas adicionais). */
export type ProjectionCommand = Extract<Command, { type: 'setPlanProjections' }>;

/**
 * Aplica `setPlanProjections`: `undefined` apaga o campo (volta à linha predefinida); lista vazia grava "nenhuma".
 * Origens que não existem mais são descartadas na gravação, e a leitura também as esconde.
 */
export function applyProjectionCommand(p: Project, c: Command, lang: Lang = 'pt'): boolean {
  if (c.type !== 'setPlanProjections') return false;
  const level = p.levels.find((l) => l.id === c.levelId);
  if (!level) throw new Error(t(lang, 'md_level_missing'));
  const pv = c.planId === undefined ? undefined : planViewFor(p, c.levelId, c.planId);
  if (c.planId !== undefined && !pv) throw new Error(t(lang, 'md_plan_view_missing'));
  const value = c.projections === undefined ? undefined : normalizePlanProjections(p, c.projections);
  if (pv) {
    p.planViews = (p.planViews ?? []).map((x) => {
      if (x.id !== pv.id) return x;
      const next = { ...x };
      if (value === undefined) delete next.projections;
      else next.projections = value;
      return next;
    });
  } else {
    p.levels = p.levels.map((l) => {
      if (l.id !== c.levelId) return l;
      const next = { ...l };
      if (value === undefined) delete next.projections;
      else next.projections = value;
      return next;
    });
  }
  return true;
}
