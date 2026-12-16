import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, type Id, type SectionView } from '@hestia/model';
import type { PointerInfo, ToolEnv, ToolOptions } from './index.ts';
import { gripHoldAt, ringHandlePreview } from './selectGrips.ts';
import { sectionMarkGripAt, sectionMarkHandlePreview } from './sectionMarkGrips.ts';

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
  return { store, env, select: (ids: Id[]) => { selection = ids; } };
}

const P = (x: number, y: number, extra: Partial<PointerInfo> = {}): PointerInfo => ({ raw: { x, y }, shift: false, ctrl: false, alt: false, ...extra });
const VIEW: SectionView = { id: 'v1', name: 'Corte A', kind: 'section', a: { x: 1, y: 2 }, b: { x: 5, y: 2 }, depth: 4 };
const viewOf = (s: ProjectStore) => s.project.views.find((v) => v.id === 'v1')!;

describe('alças do corte segmentado: inserir e remover salto', () => {
  it('a alça de salto aparece fora do meio (o meio continua movendo a linha inteira)', () => {
    const { store, env, select } = makeEnv();
    store.exec({ type: 'addView', view: { ...VIEW } });
    select(['v1']);
    const handles = sectionMarkHandlePreview(store.project, ['v1']);
    expect(handles.filter((h) => h.kind === 'sectionHandle').length).toBeGreaterThan(0);
    // O ponto médio não é alça (continua sendo o arrasto da linha inteira).
    expect(gripHoldAt(env, { x: 3, y: 2 })).toBeNull();
    expect(sectionMarkGripAt(store.project, ['v1'], { x: 2, y: 2 }, 0.01)).toMatchObject({ kind: 'jog', jog: null });
  });

  it('draga a alça na perpendicular e cria um degrau de 2 vértices em um passo de desfazer', () => {
    const { store, env, select } = makeEnv();
    store.exec({ type: 'addView', view: { ...VIEW } });
    select(['v1']);
    const hold = gripHoldAt(env, { x: 2, y: 2 })!;
    expect(hold).not.toBeNull();
    const items = hold.drag(P(2, 3.5), () => ({ x: 2, y: 3.5 }));
    expect(items.some((i) => i.kind === 'sectionLine')).toBe(true);
    expect(viewOf(store).vertices).toBeUndefined();
    hold.release(P(2, 3.5), () => {});
    const v = viewOf(store);
    expect(v.vertices).toHaveLength(2);
    expect(v.a).toEqual({ x: 1, y: 3.5 });
    expect(v.b).toEqual(VIEW.b);
    expect(v.vertices).toEqual([{ x: 2, y: 3.5 }, { x: 2, y: 2 }]);
    const path = [v.a, ...v.vertices!, v.b];
    for (let i = 1; i < path.length; i++) {
      const dx = Math.abs(path[i]!.x - path[i - 1]!.x), dy = Math.abs(path[i]!.y - path[i - 1]!.y);
      expect(Math.min(dx, dy)).toBeLessThan(1e-9);
      expect(Math.max(dx, dy)).toBeGreaterThan(0);
    }
    store.undo();
    expect(viewOf(store)).toEqual(VIEW);
  });

  it('draga a alça do salto de volta para a linha e remove o salto', () => {
    const { store, env, select } = makeEnv();
    const vertices = [{ x: 1.5, y: 2 }, { x: 1.5, y: 3.5 }, { x: 2.5, y: 3.5 }, { x: 2.5, y: 2 }];
    const jogged: SectionView = { ...VIEW, vertices };
    store.exec({ type: 'addView', view: jogged });
    select(['v1']);
    // O meio do trecho deslocado está em (2, 3.5).
    const g = sectionMarkGripAt(store.project, ['v1'], { x: 2, y: 3.5 }, 0.01);
    expect(g).toMatchObject({ kind: 'jog', at: { x: 2, y: 3.5 } });
    const hold = gripHoldAt(env, { x: 2, y: 3.5 })!;
    hold.drag(P(2, 2), () => ({ x: 2, y: 2 }));
    hold.release(P(2, 2), () => {});
    expect(viewOf(store).vertices).toBeUndefined();
    expect(viewOf(store).a).toEqual(VIEW.a);
    expect(viewOf(store).b).toEqual(VIEW.b);
    // Em um passo de desfazer o salto volta.
    store.undo();
    expect(viewOf(store).vertices).toEqual(vertices);
  });

  it('as alças de ponta continuam iguais e as extras não mudam a contagem de pontos', () => {
    const { store, select } = makeEnv();
    store.exec({ type: 'addView', view: { ...VIEW } });
    select(['v1']);
    const pts = ringHandlePreview(store.project, ['v1'], null).filter((i) => i.kind === 'point');
    expect(pts).toEqual([{ kind: 'point', at: { x: 1, y: 2 } }, { kind: 'point', at: { x: 5, y: 2 } }]);
  });
});
