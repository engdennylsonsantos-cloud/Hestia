import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@hestia/geom';
import { resolveLevel } from '@hestia/engine';
import { ProjectStore, createEmptyProject, makeLevel, makeWall, type Id, type Opening, type Project } from '@hestia/model';
import { buildPlanDrawList, type PlanInput } from './build.ts';
import { LIGHT } from './types.ts';

/**
 * Issue #62: no 2º pavimento as portas apareciam só com folha e arco, sem o caixilho cortado. A cota do corte da vista é
 * absoluta e a base da parede caía em 0 quando o quadro da parede não trazia cota, então o corte local passava acima da
 * porta (4,30 m numa porta de 2,10 m). A base agora vem da parede resolvida no nível.
 */
const P = (x: number, y: number): Vec2 => ({ x, y });

function projeto(): Project {
  const p0 = createEmptyProject();
  const s = new ProjectStore({ ...p0, levels: [...p0.levels.map((l) => (l.id === 'lv_0' ? { ...l, elevation: 0.3 } : l)), makeLevel({ id: 'lv_sup', name: '2 pavimento', elevation: 3.1 })] });
  for (const lv of ['lv_0', 'lv_sup']) {
    s.exec({ type: 'addWall', wall: makeWall({ id: `w_${lv}`, typeId: 'wt_alv14', levelId: lv, a: P(0, 0), b: P(4, 0), height: 2.8 }) });
    const porta: Opening = { id: `d_${lv}`, kind: 'door', typeId: 'ot_p80', hostId: `w_${lv}`, offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' };
    s.exec({ type: 'addOpening', opening: porta });
  }
  return s.project;
}

function cortesDoCaixilho(p: Project, levelId: Id): number {
  const input = { project: p, levelId, resolved: resolveLevel(p, levelId, new Map()), below: null, viewport: { cx: 2, cy: 0, zoom: 100, width: 800, height: 600 }, theme: LIGHT, dark: false, selection: [], hover: null, preview: [], inference: null, showGrid: false } as PlanInput;
  return buildPlanDrawList(input).strokes.filter((s) => (s as { role?: string }).role === 'jamb').length;
}

describe('esquadria em pavimento superior (issue #62)', () => {
  it('a porta do 2º pavimento mostra o caixilho cortado como no térreo', () => {
    const p = projeto();
    const terreo = cortesDoCaixilho(p, 'lv_0');
    expect(terreo).toBeGreaterThan(0);
    expect(cortesDoCaixilho(p, 'lv_sup')).toBe(terreo);
  });
});
