import { describe, expect, it } from 'vitest';
import { ProjectStore, type SectionView } from '@hestia/model';
import { makeEnv, P, tool } from './testEnv.ts';
import { gripHoldAt } from './selectGrips.ts';
import { insertSectionMarkVertex, removeSectionMarkVertex } from './sectionMarkGrips.ts';
import type { PointerInfo, Tool, ToolEnv } from './types.ts';

const VIEW: SectionView = { id: 'v1', name: 'Corte A', kind: 'section', a: { x: 1, y: 2 }, b: { x: 5, y: 2 }, depth: 4 };

function withView(view: SectionView = VIEW) {
  const ctx = makeEnv();
  ctx.store.exec({ type: 'addView', view });
  ctx.env.setSelection(['v1']);
  return { ...ctx, view };
}

const viewOf = (store: ProjectStore): SectionView => store.project.views.find((v) => v.id === 'v1')!;

/** Arrasto: move até o início, pressiona, arrasta por um ponto intermediário e solta em `to`. */
const drag = (t: Tool, from: [number, number], to: [number, number], extra: Partial<PointerInfo> = {}) => {
  t.move(P(...from));
  t.down!(P(...from, extra));
  t.drag!(P((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, extra));
  t.drag!(P(...to, extra));
  t.up!(P(...to, extra));
};

describe('alças segmentadas: degrau, limpeza e vértices', () => {
  it('a alça em 1/4 cria um degrau de 2 vértices, move a ponta a e perde só a ref a num passo', () => {
    const view: SectionView = { ...VIEW };
    const ctx = withView(view);
    ctx.store.exec({ type: 'updateView', id: 'v1', patch: { refs: { a: { wallId: 'wx', end: 'a' }, b: { wallId: 'wy', end: 'b' } } } });
    const antes = structuredClone(viewOf(ctx.store));
    const hold = gripHoldAt(ctx.env, { x: 2, y: 2 })!;
    hold.drag(P(2, 3.5), () => ({ x: 2, y: 3.5 }));
    hold.release(P(2, 3.5), () => {});
    const v = viewOf(ctx.store);
    expect(v.a).toEqual({ x: 1, y: 3.5 });
    expect(v.b).toEqual({ x: 5, y: 2 });
    expect(v.vertices).toEqual([{ x: 2, y: 3.5 }, { x: 2, y: 2 }]);
    expect(v.refs?.a).toBeUndefined();
    expect(v.refs?.b).toEqual({ wallId: 'wy', end: 'b' });
    ctx.store.undo();
    expect(viewOf(ctx.store)).toEqual(antes);
  });

  it('a alça em 3/4 move a ponta b com degrau de 2 vértices e limpa numa edição', () => {
    const ctx = withView();
    const hold = gripHoldAt(ctx.env, { x: 4, y: 2 })!;
    hold.drag(P(4, 3.5), () => ({ x: 4, y: 3.5 }));
    hold.release(P(4, 3.5), () => {});
    const v = viewOf(ctx.store);
    expect(v.a).toEqual({ x: 1, y: 2 });
    expect(v.b).toEqual({ x: 5, y: 3.5 });
    expect(v.vertices).toEqual([{ x: 4, y: 2 }, { x: 4, y: 3.5 }]);
    ctx.store.undo();
    expect(viewOf(ctx.store)).toEqual(VIEW);
  });

  it('limpeza ao soltar o arrasto tira vértices repetidos e colineares em um passo', () => {
    const view: SectionView = {
      ...VIEW,
      vertices: [{ x: 2, y: 3 }, { x: 3, y: 2 }, { x: 4, y: 2 }],
    };
    const ctx = withView(view);
    const hold = gripHoldAt(ctx.env, { x: 2, y: 3 })!;
    hold.drag(P(3, 2), () => ({ x: 3, y: 2 }));
    hold.release(P(3, 2), () => {});
    expect(viewOf(ctx.store).vertices).toBeUndefined();
    ctx.store.undo();
    expect(viewOf(ctx.store)).toEqual(view);
  });

  it('removeSectionMarkVertex remove o vértice e limpa os colineares resultantes em um passo', () => {
    const view: SectionView = {
      ...VIEW,
      vertices: [{ x: 2, y: 2 }, { x: 3, y: 3 }, { x: 4, y: 2 }],
    };
    const ctx = withView(view);
    expect(removeSectionMarkVertex(ctx.env as ToolEnv, viewOf(ctx.store), 1)).toBe(true);
    expect(viewOf(ctx.store).vertices).toBeUndefined();
    expect(viewOf(ctx.store).a).toEqual(VIEW.a);
    expect(viewOf(ctx.store).b).toEqual(VIEW.b);
    ctx.store.undo();
    expect(viewOf(ctx.store).vertices).toEqual(view.vertices);
  });

  it('Delete com o cursor sobre a alça de vértice remove o vértice sem apagar a vista', () => {
    const view: SectionView = { ...VIEW, vertices: [{ x: 2, y: 3 }, { x: 3, y: 4 }] };
    const ctx = withView(view);
    const t = tool('select', ctx.env);
    t.move(P(2, 3));
    expect(t.deleteKey?.()).toBe(true);
    expect(ctx.store.project.views).toHaveLength(1);
    expect(viewOf(ctx.store).vertices).toEqual([{ x: 3, y: 4 }]);
    ctx.store.undo();
    expect(viewOf(ctx.store).vertices).toEqual(view.vertices);
  });

  it('arrastar um vértice sobre o vizinho funde os dois e desfazer volta em um passo', () => {
    const view: SectionView = { ...VIEW, vertices: [{ x: 2, y: 3 }, { x: 3, y: 3 }] };
    const ctx = withView(view);
    const t = tool('select', ctx.env);
    drag(t, [2, 3], [3, 3]);
    expect(viewOf(ctx.store).vertices).toEqual([{ x: 3, y: 3 }]);
    ctx.store.undo();
    expect(viewOf(ctx.store).vertices).toEqual(view.vertices);
  });

  it('insertSectionMarkVertex grava o vértice projetado sem limpá-lo (fica colinear até mover/apagar)', () => {
    const ctx = withView();
    expect(insertSectionMarkVertex(ctx.env as ToolEnv, viewOf(ctx.store), 0, { x: 3, y: 2.7 })).toBe(true);
    expect(viewOf(ctx.store).vertices).toEqual([{ x: 3, y: 2 }]);
    ctx.store.undo();
    expect(viewOf(ctx.store)).toEqual(VIEW);
  });
});

describe('alças segmentadas: Orto (F8) e Polar (F10)', () => {
  it('ortogonal ligado trava a ponta e o vértice no vizinho', () => {
    const ctx = withView();
    ctx.options.orthoLock = true;
    const t = tool('select', ctx.env);
    drag(t, [1, 2], [0, 2.4]);
    expect(viewOf(ctx.store).a.y).toBeCloseTo(2, 6);
    expect(viewOf(ctx.store).b).toEqual({ x: 5, y: 2 });
    ctx.store.undo();
    expect(viewOf(ctx.store)).toEqual(VIEW);

    const comVertice: SectionView = { ...VIEW, vertices: [{ x: 2, y: 2 }] };
    const ctx2 = withView(comVertice);
    ctx2.options.orthoLock = true;
    const t2 = tool('select', ctx2.env);
    drag(t2, [2, 2], [1.2, 3.2]);
    expect(viewOf(ctx2.store).vertices).toHaveLength(1);
    expect(viewOf(ctx2.store).vertices![0]!.x).toBeCloseTo(1, 6);
    expect(viewOf(ctx2.store).vertices![0]!.y).toBeCloseTo(3.2, 6);
  });

  it('polar ligado trava a ponta e a alça de degrau nos ângulos configurados', () => {
    const ctx = withView();
    ctx.options.angleMode = { ortho: false, polar: true, polarIncrementDeg: 45 };
    const t = tool('select', ctx.env);
    drag(t, [1, 2], [3.9, 2.9]);
    expect(viewOf(ctx.store).a.x).toBeCloseTo(4, 6);
    expect(viewOf(ctx.store).a.y).toBeCloseTo(3, 6);
    expect(viewOf(ctx.store).b).toEqual({ x: 5, y: 2 });
    ctx.store.undo();
    expect(viewOf(ctx.store)).toEqual(VIEW);

    const ctx2 = withView();
    ctx2.options.angleMode = { ortho: false, polar: true, polarIncrementDeg: 45 };
    const t2 = tool('select', ctx2.env);
    drag(t2, [2, 2], [3.1, 3.2]);
    const v = viewOf(ctx2.store);
    expect(v.a.x).toBeCloseTo(2.15, 6);
    expect(v.a.y).toBeCloseTo(3.15, 6);
    expect(v.b).toEqual({ x: 5, y: 2 });
    expect(v.vertices).toHaveLength(2);
    expect(v.vertices![0]!.x).toBeCloseTo(3.15, 6);
    expect(v.vertices![0]!.y).toBeCloseTo(3.15, 6);
    expect(v.vertices![1]!.x).toBeCloseTo(3.15, 6);
    expect(v.vertices![1]!.y).toBeCloseTo(2, 6);
  });
});
