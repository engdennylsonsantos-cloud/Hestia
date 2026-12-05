import { describe, expect, it } from 'vitest';
import {
  makeWall,
  northArrowFamilyFor,
  norteVerdadeiroEmGraus,
  rotacaoEfetivaDaSeta,
  type SymbolAnnotation,
} from '@hestia/model';
import { SelectTool } from './selectTool.ts';
import { RotateTool } from './transformTools.ts';
import { symbolRotationHandlePoint } from './northArrowRotate.ts';
import { makeEnv } from './testEnv.ts';

const GRAU = Math.PI / 180;

function ptr(x: number, y: number) {
  return { raw: { x, y }, shift: false, ctrl: false, alt: false };
}

function seta(id: string, at = { x: 5, y: 5 }): SymbolAnnotation {
  return { id, kind: 'northArrow', at, rotation: 0 };
}

describe('seta norte girada no desenho acompanha a Localização', () => {
  it('girar pela alça de rotação muda o norte verdadeiro e o desfazer volta a seta e o norte', () => {
    const { store, env } = makeEnv();
    store.exec({ type: 'addSymbol', levelId: 'lv_0', item: seta('sy1') });
    env.setSelection(['sy1']);

    const handle = symbolRotationHandlePoint(store.project, 'lv_0', seta('sy1'));
    const alvo = { x: 5 + 1, y: 5 }; // 90° horário a partir do +y
    const sel = new SelectTool(env);
    sel.down(ptr(handle.x, handle.y));
    sel.drag(ptr(alvo.x, alvo.y));
    sel.up(ptr(alvo.x, alvo.y));

    expect(norteVerdadeiroEmGraus(store.project)).toBeCloseTo(90, 9);
    const fam = northArrowFamilyFor(store.project.settings);
    expect(rotacaoEfetivaDaSeta(store.project, fam)).toBeCloseTo(90 * GRAU, 12);

    store.undo();
    expect(norteVerdadeiroEmGraus(store.project)).toBeCloseTo(0, 12);
  });

  it('mover a seta (sem girar) não muda o norte do projeto', () => {
    const { store, env } = makeEnv();
    store.exec({ type: 'addSymbol', levelId: 'lv_0', item: seta('sy1') });
    env.setSelection(['sy1']);

    const sel = new SelectTool(env);
    sel.down(ptr(5, 5));
    sel.drag(ptr(7, 6));
    sel.up(ptr(7, 6));

    expect(store.project.levels[0]!.symbols![0]!.at).toEqual({ x: 7, y: 6 });
    expect(norteVerdadeiroEmGraus(store.project)).toBeCloseTo(0, 12);
  });

  it('girar a seleção com seta e paredes muda o norte, e um único desfazer volta os dois', () => {
    const { store, env } = makeEnv();
    store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
    store.exec({ type: 'addSymbol', levelId: 'lv_0', item: seta('sy1', { x: 10, y: 10 }) });
    env.setSelection(['w1', 'sy1']);

    const rot = new RotateTool(env);
    rot.start();
    rot.click(ptr(0, 0));
    rot.click(ptr(1, 0));
    rot.click(ptr(0, 1));

    const wall = store.project.elements['w1'];
    expect(wall).toMatchObject({ kind: 'wall' });
    if (wall?.kind !== 'wall') throw new Error('parede sumiu');
    expect(wall.a.x).toBeCloseTo(0, 12);
    expect(wall.a.y).toBeCloseTo(0, 12);
    expect(wall.b.x).toBeCloseTo(0, 12);
    expect(wall.b.y).toBeCloseTo(4, 12);
    expect(norteVerdadeiroEmGraus(store.project)).toBeCloseTo(90, 9);

    store.undo();
    const voltou = store.project.elements['w1'];
    expect(voltou).toMatchObject({ kind: 'wall' });
    if (voltou?.kind !== 'wall') throw new Error('parede sumiu ao desfazer');
    expect(voltou.a.x).toBeCloseTo(0, 12);
    expect(voltou.a.y).toBeCloseTo(0, 12);
    expect(voltou.b.x).toBeCloseTo(4, 12);
    expect(voltou.b.y).toBeCloseTo(0, 12);
    expect(norteVerdadeiroEmGraus(store.project)).toBeCloseTo(0, 12);
  });

  it('com várias setas, todas seguem o mesmo norte', () => {
    const { store, env } = makeEnv();
    store.exec({ type: 'addSymbol', levelId: 'lv_0', item: seta('sy1') });
    store.exec({ type: 'addSymbol', levelId: 'lv_0', item: seta('sy2', { x: 12, y: 4 }) });
    env.setSelection(['sy1']);

    const handle = symbolRotationHandlePoint(store.project, 'lv_0', seta('sy1'));
    const sel = new SelectTool(env);
    sel.down(ptr(handle.x, handle.y));
    sel.drag(ptr(6, 5));
    sel.up(ptr(6, 5));

    const p = store.project;
    expect(norteVerdadeiroEmGraus(p)).toBeCloseTo(90, 9);
    for (const s of p.levels[0]!.symbols!) {
      expect(rotacaoEfetivaDaSeta(p, northArrowFamilyFor(p.settings, s.familyId))).toBeCloseTo(90 * GRAU, 12);
    }
  });
});
