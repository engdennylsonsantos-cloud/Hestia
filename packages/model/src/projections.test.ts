import { describe, expect, it } from 'vitest';
import {
  LINE_STYLE_FINA,
  LINE_STYLE_OCULTA,
  LINE_STYLE_PROJECAO,
  PROJECTION_DEFAULT_ID,
  ProjectStore,
  SCHEMA_VERSION,
  createEmptyProject,
  defaultPlanProjection,
  lineStyleUsage,
  makePlanView,
  makeWall,
  migrateProject,
  planProjectionsOf,
  projectionSourceKey,
  projectionSourcesOf,
  storedPlanProjections,
  type PlanProjection,
  type Project,
} from './index.ts';

/** Projeto com duas paredes no nível de cima (o de baixo fica vazio, para isolar a projeção). */
function twoLevels(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 4, y: 0 }, b: { x: 4, y: 3 } }) });
  return s.project;
}

const proj = (id: string, source: PlanProjection['source'], content: PlanProjection['content'] = 'all', styleId = LINE_STYLE_OCULTA): PlanProjection => ({ id, source, content, styleId });

describe('projeções entre plantas: opcionais, linha sugerida (issue #64, etapa 1)', () => {
  it('planta sem lista gravada não projeta nada; a linha sugerida é planta do nível acima, contorno externo', () => {
    const p = twoLevels();
    expect(planProjectionsOf(p, 'lv_0')).toEqual([]);
    expect(storedPlanProjections(p, 'lv_0')).toBeUndefined();
    expect(defaultPlanProjection(p, 'lv_0')).toEqual({ id: PROJECTION_DEFAULT_ID, source: { levelId: 'lv_1' }, content: 'outline', styleId: LINE_STYLE_PROJECAO });
  });

  it('o nível mais alto não projeta nada (não há planta acima)', () => {
    expect(planProjectionsOf(twoLevels(), 'lv_1')).toEqual([]);
    expect(defaultPlanProjection(twoLevels(), 'lv_1')).toBeUndefined();
  });

  it('lista vazia gravada = nenhuma projeção (o usuário apagou a linha predefinida)', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [] });
    expect(storedPlanProjections(s.project, 'lv_0')).toEqual([]);
    expect(planProjectionsOf(s.project, 'lv_0')).toEqual([]);
  });

  it('comando grava a lista e `undefined` tira a projeção (volta a não projetar nada)', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [proj('a', { levelId: 'lv_1' }, 'outline')] });
    expect(planProjectionsOf(s.project, 'lv_0').map((x) => [x.id, x.content, x.styleId])).toEqual([['a', 'outline', LINE_STYLE_OCULTA]]);
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: undefined });
    expect(storedPlanProjections(s.project, 'lv_0')).toBeUndefined();
    expect(planProjectionsOf(s.project, 'lv_0')).toEqual([]);
  });

  it('origem inexistente não entra na gravação nem na leitura (planta excluída sai da lista)', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [proj('a', { levelId: 'nao_existe' }), proj('b', { levelId: 'lv_1' })] });
    expect(storedPlanProjections(s.project, 'lv_0')!.map((x) => x.id)).toEqual(['b']);
    const p = { ...s.project, levels: s.project.levels.filter((l) => l.id !== 'lv_1') };
    expect(planProjectionsOf(p, 'lv_0')).toEqual([]);
  });

  it('planta de disciplina usa a planta de mesma disciplina do nível acima quando existe', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_est_0', levelId: 'lv_0', discipline: 'estrutura', name: 'Estrutura' }) });
    s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_est_1', levelId: 'lv_1', discipline: 'estrutura', name: 'Estrutura' }) });
    expect(planProjectionsOf(s.project, 'lv_0', 'pv_est_0')).toEqual([]);
    expect(defaultPlanProjection(s.project, 'lv_0', 'pv_est_0')?.source).toEqual({ levelId: 'lv_1', planId: 'pv_est_1' });
  });

  it('arquivo antigo (sem o campo) abre sem projeções; esquema não muda', () => {
    const p = twoLevels();
    const bruto = JSON.parse(JSON.stringify(p)) as Project;
    for (const level of bruto.levels) delete level.projections;
    delete bruto.planViews;
    const lido = migrateProject(bruto);
    expect(lido.schemaVersion).toBe(SCHEMA_VERSION);
    expect(lido.levels.every((l) => l.projections === undefined)).toBe(true);
    expect(planProjectionsOf(lido, 'lv_0')).toEqual([]);
  });
});

describe('projeções entre plantas: origens por disciplina e uso do estilo', () => {
  it('a lista de origens traz as plantas padrão e as de disciplina, ordenadas por disciplina', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_est', levelId: 'lv_0', discipline: 'estrutura', name: 'Estrutura' }) });
    const origens = projectionSourcesOf(s.project);
    expect(origens.filter((o) => o.discipline === 'arquitetura').map((o) => o.levelId)).toEqual(['lv_0', 'lv_1']);
    expect(origens.filter((o) => o.discipline === 'estrutura').map((o) => o.planId)).toEqual(['pv_est']);
    expect(projectionSourceKey({ levelId: 'lv_1' })).not.toBe(projectionSourceKey({ levelId: 'lv_1', planId: 'pv_est' }));
  });

  it('um estilo usado por projeção conta no uso e é reatribuído ao excluir', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [proj('a', { levelId: 'lv_1' }, 'all', LINE_STYLE_OCULTA)] });
    expect(lineStyleUsage(s.project)[LINE_STYLE_OCULTA]).toBe(1);
    s.exec({ type: 'removeLineStyle', id: LINE_STYLE_OCULTA, reassignTo: LINE_STYLE_FINA });
    expect(storedPlanProjections(s.project, 'lv_0')![0]!.styleId).toBe(LINE_STYLE_FINA);
  });
});
