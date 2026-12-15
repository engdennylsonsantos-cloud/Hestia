import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, type Id } from '@hestia/model';
import type { PointerInfo, Tool, ToolEnv, ToolOptions } from './types.ts';
import { SectionTool } from './sectionTool.ts';

function makeEnv(store = new ProjectStore(createEmptyProject())) {
  let selection: Id[] = [];
  const options: ToolOptions = {
    wallTypeId: 'wt_alv14', locationLine: 'wallCenter', wallHeight: 2.8, chain: true, wallShape: 'line',
    doorTypeId: 'ot_p80', windowTypeId: 'ot_j120', orthoLock: false, arrayCount: 3, offsetDistance: 1,
    rotateCopy: false, mirrorCopy: false, offsetCopy: true, floorTypeId: 'ft_ceram', floorOffset: 0, slabTypeId: 'ls_mac12', slabOffset: 0, slabSlopePercent: 2,
  };
  const env: ToolEnv = {
    project: () => store.project,
    levelId: () => 'lv_0',
    selection: () => selection,
    setSelection: (ids) => { selection = ids; },
    exec: (c) => store.exec(c),
    transaction: (l, fn) => store.transaction(l, fn),
    metersPerPixel: () => 0.01,
    gridStep: () => 0.1,
    say: () => {},
    done: () => {},
    options: () => options,
  };
  return { store, env };
}

const P = (x: number, y: number): PointerInfo => ({ raw: { x, y }, shift: false, ctrl: false, alt: false });
const clickAt = (t: Tool, x: number, y: number) => { t.move(P(x, y)); t.click(P(x, y)); };

describe('ferramenta Corte: desenho segmentado clique a clique', () => {
  it('cliques seguintes ao trecho inicial acrescentam vértices à linha segmentada', () => {
    const { store, env } = makeEnv();
    const t = new SectionTool(env);
    t.start();
    clickAt(t, 0, 0);
    clickAt(t, 4, 0);
    clickAt(t, 4, 3);
    clickAt(t, 8, 3);
    const v = store.project.views[0]!;
    expect(v.a).toEqual({ x: 0, y: 0 });
    expect(v.b).toEqual({ x: 8, y: 3 });
    expect(v.vertices).toEqual([{ x: 4, y: 0 }, { x: 4, y: 3 }]);
    expect(store.project.views).toHaveLength(1);
  });
});
