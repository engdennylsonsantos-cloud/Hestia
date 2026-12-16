import { describe, expect, it } from 'vitest';
import { resolveLevel } from '@hestia/engine';
import { LINE_STYLE_OCULTA, LINE_STYLE_PROJECAO, ProjectStore, createEmptyProject, makeLevel, makeWall, type Project } from '@hestia/model';
import { buildPlanDrawList, type PlanInput } from './build.ts';
import { LIGHT } from './types.ts';

/** Projeto com duas paredes retas no nível de cima e nada no térreo. */
function twoLevels(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 4, y: 0 }, b: { x: 4, y: 3 } }) });
  return s.project;
}

function draw(p: Project, extra: Partial<PlanInput> = {}) {
  const input: PlanInput = {
    project: p,
    levelId: 'lv_0',
    resolved: resolveLevel(p, 'lv_0', new Map()),
    below: null,
    viewport: { cx: 2, cy: 1.5, zoom: 100, width: 800, height: 600 },
    theme: LIGHT,
    dark: false,
    selection: [],
    hover: null,
    preview: [],
    inference: null,
    showGrid: false,
    ...extra,
  };
  return buildPlanDrawList(input);
}

/** Projeto com a projeção LIGADA na planta térrea: contorno do nível acima, no estilo de projeção do projeto. */
function comProjecao(): Project {
  const s = new ProjectStore(twoLevels());
  s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [{ id: 'proj_on', source: { levelId: 'lv_1' }, content: 'outline', styleId: LINE_STYLE_PROJECAO }] });
  return s.project;
}

describe('projeções entre plantas na planta (issue #64, etapa 1)', () => {
  it('sem a projeção ligada, a planta desenha como antes (nada da origem)', () => {
    expect(draw(twoLevels()).strokes).toHaveLength(0);
  });

  it('ligada, desenha o contorno do nível acima, tracejado e sem preenchimento', () => {
    const d = draw(comProjecao());
    expect(d.fills).toHaveLength(0);
    expect(d.strokes.length).toBeGreaterThan(1);
    // Estilo de projeção do projeto: cinza e tracejado, em peças de papel (nada de traço contínuo fechado).
    expect(new Set(d.strokes.map((s) => s.color))).toEqual(new Set(['#7f8c8d']));
    expect(d.strokes.every((s) => s.closed === false)).toBe(true);
    expect(d.strokes.every((s) => s.alpha === 1)).toBe(true);
  });

  it('lista vazia não projeta nada', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [] });
    expect(draw(s.project).strokes).toHaveLength(0);
  });

  it('a planta de origem com elementos ocultos não entra no contorno', () => {
    const p = twoLevels();
    const levels = p.levels.map((l) => (l.id === 'lv_1' ? { ...l, hidden: { elements: ['w1', 'w2'] } } : l));
    expect(draw({ ...p, levels }).strokes).toHaveLength(0);
  });

  it('"Tudo" traz os traços do modelo da origem, sem rótulos nem preenchimentos', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [{ id: 'p1', source: { levelId: 'lv_1' }, content: 'all', styleId: LINE_STYLE_OCULTA }] });
    const d = draw(s.project);
    expect(d.fills).toHaveLength(0);
    expect(d.labels).toHaveLength(0);
    expect(d.strokes.length).toBeGreaterThan(draw(twoLevels()).strokes.length);
  });

  it('o estilo escolhido manda na cor (estilo de linha do projeto)', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({
      type: 'upsertLineStyle',
      style: { id: 'ls_teste', name: 'Teste', weight: 2, color: '#123456', pattern: 'dotted' },
    });
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [{ id: 'p1', source: { levelId: 'lv_1' }, content: 'outline', styleId: 'ls_teste' }] });
    const d = draw(s.project);
    expect(d.strokes.length).toBeGreaterThan(0);
    expect(new Set(d.strokes.map((x) => x.color))).toEqual(new Set(['#123456']));
  });

  it('a projeção ligada usa o estilo de projeção do projeto', () => {
    const d = draw(comProjecao());
    expect(d.strokes.length).toBeGreaterThan(0);
    expect(new Set(d.strokes.map((x) => x.color))).toEqual(new Set(['#7f8c8d']));
  });

  it('não encadeia: as projeções da planta de origem não entram', () => {
    const cenario = (origemComProjecao: boolean): Project => {
      const s = new ProjectStore(createEmptyProject());
      s.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_2', name: 'Pavimento 3', elevation: 6 }) });
      s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
      s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_2', a: { x: 20, y: 20 }, b: { x: 24, y: 20 } }) });
      s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [{ id: 'p0', source: { levelId: 'lv_1' }, content: 'all', styleId: LINE_STYLE_OCULTA }] });
      if (origemComProjecao) {
        s.exec({ type: 'setPlanProjections', levelId: 'lv_1', projections: [{ id: 'p1', source: { levelId: 'lv_2' }, content: 'all', styleId: LINE_STYLE_OCULTA }] });
      }
      return s.project;
    };
    expect(draw(cenario(true)).strokes.length).toBe(draw(cenario(false)).strokes.length);
  });
});
