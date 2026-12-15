import { describe, expect, it } from 'vitest';
import type { StampElement } from '@hestia/model';
import {
  alignElements, elementBox, freshElementId, handlePoint, handlesOf, moveElement, newHistory, newStampElement, pushHistory,
  redoHistory, resizeElement, snapElement, snapMm, snapMoveToTargets, snapTargets, undoHistory,
} from './stampEditorModel.ts';

const rect = (x: number, y: number, w: number, h: number, id = 'r'): StampElement => ({ id, kind: 'rect', x, y, w, h, widthMm: 0.25 });

describe('editor de carimbo: geometria', () => {
  it('encaixa na grade de mm', () => {
    expect(snapMm(3.4, 1)).toBe(3);
    expect(snapMm(3.6, 0.5)).toBe(3.5);
    expect(snapMm(3.456, 0)).toBe(3.46);
  });

  it('move retângulo e linha', () => {
    expect(moveElement(rect(1, 2, 10, 5), 3, -1)).toMatchObject({ x: 4, y: 1, w: 10, h: 5 });
    const l = moveElement({ id: 'l', kind: 'line', x1: 0, y1: 0, x2: 10, y2: 4, widthMm: 0.25 }, 2, 2);
    expect(l).toMatchObject({ x1: 2, y1: 2, x2: 12, y2: 6 });
  });

  it('alça redimensiona sem mexer na oposta e respeita o mínimo', () => {
    const r = resizeElement(rect(10, 10, 20, 10), 'se', 5, -3);
    expect(r).toMatchObject({ x: 10, y: 7, w: 25, h: 13 });
    const n = resizeElement(rect(10, 10, 20, 10), 'sw', 100, 100);
    expect(n.kind === 'rect' && n.w).toBe(1);
    expect(n.kind === 'rect' && n.h).toBe(1);
    expect(n.kind === 'rect' && n.x).toBe(29);
    expect(n.kind === 'rect' && n.y).toBe(19);
    expect(resizeElement(rect(0, 0, 10, 10), 'e', -50, 0)).toMatchObject({ w: 1 });
  });

  it('linha tem duas alças nas pontas', () => {
    const l: StampElement = { id: 'l', kind: 'line', x1: 0, y1: 0, x2: 10, y2: 4, widthMm: 0.25 };
    expect(handlesOf(l)).toEqual(['a', 'b']);
    expect(handlePoint(l, 'b')).toEqual({ x: 10, y: 4 });
    expect(resizeElement(l, 'a', 1, 1)).toMatchObject({ x1: 1, y1: 1, x2: 10, y2: 4 });
    expect(handlesOf(rect(0, 0, 1, 1))).toHaveLength(8);
    expect(handlePoint(rect(0, 0, 10, 4), 'ne')).toEqual({ x: 10, y: 4 });
  });

  it('ajusta à grade posição e tamanho', () => {
    expect(snapElement(rect(1.2, 2.7, 9.6, 4.4), 1)).toMatchObject({ x: 1, y: 3, w: 10, h: 4 });
  });

  it('alinha elementos pela caixa do conjunto', () => {
    const a = rect(0, 0, 10, 10, 'a');
    const b = rect(20, 5, 6, 4, 'b');
    expect(alignElements([a, b], 'left').map((e) => elementBox(e).x)).toEqual([0, 0]);
    expect(alignElements([a, b], 'right').map((e) => elementBox(e).x + elementBox(e).w)).toEqual([26, 26]);
    expect(alignElements([a, b], 'centerY').map((e) => elementBox(e).y + elementBox(e).h / 2)).toEqual([5, 5]);
    expect(alignElements([a], 'left')).toEqual([a]);
  });

  it('encosta nos outros elementos dentro da tolerância', () => {
    const t = { w: 100, h: 40, elements: [rect(50, 0, 10, 10, 'o')] };
    const targets = snapTargets(t, ['m']);
    const r = snapMoveToTargets({ x: 0, y: 0, w: 10, h: 10 }, 39.6, 0.2, targets, 1);
    expect(r.dx).toBeCloseTo(40);
    expect(r.dy).toBeCloseTo(0);
    expect(snapMoveToTargets({ x: 0, y: 0, w: 10, h: 10 }, 25, 25, targets, 1)).toEqual({ dx: 25, dy: 25 });
  });

  it('elementos novos e ids', () => {
    const f = newStampElement('field', 'f', { x: 1, y: 2 }, 'status');
    expect(f).toMatchObject({ kind: 'field', field: 'status', x: 1, y: 2 });
    expect(freshElementId({ elements: [rect(0, 0, 1, 1, 'rect-1')] }, 'rect')).toBe('rect-2');
  });
});

describe('editor de carimbo: desfazer', () => {
  it('desfaz, refaz e descarta o futuro ao editar', () => {
    let h = newHistory(1);
    h = pushHistory(h, 2);
    h = pushHistory(h, 3);
    h = undoHistory(h);
    expect(h.present).toBe(2);
    h = redoHistory(h);
    expect(h.present).toBe(3);
    h = undoHistory(undoHistory(h));
    h = pushHistory(h, 9);
    expect(h.future).toEqual([]);
    expect(undoHistory(h).present).toBe(1);
    expect(undoHistory(newHistory(5)).present).toBe(5);
    expect(pushHistory(h, 9)).toBe(h);
  });
});
