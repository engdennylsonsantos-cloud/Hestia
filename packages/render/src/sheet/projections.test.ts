import { describe, expect, it } from 'vitest';
import { LINE_STYLE_PROJECAO, ProjectStore, createEmptyProject, makeWall, type Project, type SheetViewport } from '@hestia/model';
import { planPartsOf } from './viewports.ts';

/** Duas paredes no nível de cima; o térreo fica vazio para isolar a projeção, que é ligada explicitamente. */
function twoLevels(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 4, y: 0 }, b: { x: 4, y: 3 } }) });
  s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [{ id: 'proj_on', source: { levelId: 'lv_1' }, content: 'outline', styleId: LINE_STYLE_PROJECAO }] });
  return s.project;
}

const vp: SheetViewport = {
  id: 's_vp',
  view: { kind: 'plan', levelId: 'lv_0' },
  at: { x: 10, y: 10 },
  size: { w: 120, h: 90 },
  scale: 100,
};

describe('projeções entre plantas na prancha (issue #64)', () => {
  it('a prancha usa a mesma lista da tela: a projeção ligada sai em linhas, sem texto', () => {
    const parts = planPartsOf(twoLevels(), 'lv_0', vp);
    expect(parts.paths.length).toBeGreaterThan(0);
    expect(parts.paths.every((p) => p.color === '#7f8c8d')).toBe(true);
    expect(parts.paths.every((p) => p.widthMm > 0)).toBe(true);
    expect(parts.texts).toHaveLength(0);
    expect(parts.fills).toHaveLength(0);
  });

  it('lista vazia não desenha a projeção na prancha', () => {
    const s = new ProjectStore(twoLevels());
    s.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [] });
    expect(planPartsOf(s.project, 'lv_0', vp).paths).toHaveLength(0);
  });
});
