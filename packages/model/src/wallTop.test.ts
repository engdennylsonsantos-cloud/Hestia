import { describe, expect, it } from 'vitest';
import {
  createEmptyProject,
  makeLevel,
  makeWall,
  ProjectStore,
  setWallTop,
  wallBaseElevation,
  wallHeight,
  wallTopElevation,
  wallTopIssue,
  type Project,
  type Wall,
} from './index.ts';

/** Térreo 0, 2º 3, 3º 6 e 4º 9 (cenários A–K da ficha r17). */
function projeto(): ProjectStore {
  const p = createEmptyProject();
  p.levels = [
    makeLevel({ id: 'lv_0', name: 'Térreo', elevation: 0 }),
    makeLevel({ id: 'lv_1', name: '2º', elevation: 3 }),
    makeLevel({ id: 'lv_2', name: '3º', elevation: 6 }),
    makeLevel({ id: 'lv_3', name: '4º', elevation: 9 }),
  ];
  return new ProjectStore(p);
}

const wall = (id: string, levelId: string, extra: Partial<Omit<Wall, 'order'>> = {}): Omit<Wall, 'order'> =>
  makeWall({ id, typeId: 'wt_alv14', levelId, a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, ...extra });

/** Aplica o patch devolvido por `setWallTop` num projeto novo (o modelo não altera o projeto recebido). */
function aplicar(p: Project, ids: string[], change: Parameters<typeof setWallTop>[2]): Project {
  const r = setWallTop(p, ids, change);
  if (!r.ok) throw new Error(`recusado: ${r.issue}`);
  const s = new ProjectStore(p);
  for (const [id, patch] of Object.entries(r.patches)) s.exec({ type: 'updateElements', ids: [id], patch });
  return s.project;
}

describe('wallTopIssue e cotas (cenários A–F)', () => {
  it('A: 2º até o 3º dá 3,0 a 6,0 (3,0 m)', () => {
    const p = projeto().project;
    const w = wall('a', 'lv_1', { topLevelId: 'lv_2' });
    expect(wallTopIssue(p, w)).toBeNull();
    expect(wallBaseElevation(p, w)).toBe(3);
    expect(wallTopElevation(p, w)).toBe(6);
    expect(wallHeight(p, w)).toBe(3);
  });

  it('B: 3º sem conexão 2,8 dá 6,0 a 8,8 (2,8 m)', () => {
    const p = projeto().project;
    const w = wall('b', 'lv_2', { height: 2.8 });
    expect(wallTopIssue(p, w)).toBeNull();
    expect(wallBaseElevation(p, w)).toBe(6);
    expect(wallTopElevation(p, w)).toBe(8.8);
    expect(wallHeight(p, w)).toBeCloseTo(2.8, 10);
  });

  it('C: Térreo até o 2º dá 0,0 a 3,0 (3,0 m)', () => {
    const p = projeto().project;
    const w = wall('c', 'lv_0', { topLevelId: 'lv_1' });
    expect(wallTopIssue(p, w)).toBeNull();
    expect(wallBaseElevation(p, w)).toBe(0);
    expect(wallTopElevation(p, w)).toBe(3);
    expect(wallHeight(p, w)).toBe(3);
  });

  it('D: base -0,2 no 2º e topo +0,5 no 3º dá 2,8 a 6,5 (3,7 m)', () => {
    const p = projeto().project;
    const w = wall('d', 'lv_1', { baseOffset: -0.2, topLevelId: 'lv_2', topOffset: 0.5 });
    expect(wallTopIssue(p, w)).toBeNull();
    expect(wallBaseElevation(p, w)).toBeCloseTo(2.8, 10);
    expect(wallTopElevation(p, w)).toBeCloseTo(6.5, 10);
    expect(wallHeight(p, w)).toBeCloseTo(3.7, 10);
  });

  it('E: topo no mesmo nível da base é below-base', () => {
    const p = projeto().project;
    expect(wallTopIssue(p, wall('e', 'lv_2', { topLevelId: 'lv_2' }))).toBe('below-base');
  });

  it('F: topo em nível abaixo da base é below-base', () => {
    const p = projeto().project;
    expect(wallTopIssue(p, wall('f', 'lv_2', { topLevelId: 'lv_1' }))).toBe('below-base');
  });
});

describe('setWallTop (P1)', () => {
  it('E/F: recusa nível de topo na base ou abaixo e não devolve patch', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: wall('w', 'lv_2') });
    expect(setWallTop(s.project, ['w'], { topLevelId: 'lv_2' })).toEqual({ ok: false, id: 'w', issue: 'below-base' });
    expect(setWallTop(s.project, ['w'], { topLevelId: 'lv_1' })).toEqual({ ok: false, id: 'w', issue: 'below-base' });
    // Nada foi alterado: a parede continua sem conexão.
    expect((s.project.elements.w as Wall).topLevelId).toBeNull();
  });

  it('J: base levada ao 3º com o topo no 3º fica abaixo da base e é recusada', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: wall('w', 'lv_1', { topLevelId: 'lv_2' }) });
    s.exec({ type: 'setElementLevel', ids: ['w'], levelId: 'lv_2', keep: 'offset' });
    const w = s.project.elements.w as Wall;
    expect(wallBaseElevation(s.project, w)).toBe(6);
    expect(wallTopElevation(s.project, w)).toBe(6);
    expect(wallTopIssue(s.project, w)).toBe('below-base');
    expect(setWallTop(s.project, ['w'], { topLevelId: 'lv_2' }).ok).toBe(false);
  });

  it('K: trocar para sem conexão preserva a altura real (3,0 m, não a altura velha 2,8)', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: wall('w', 'lv_1', { topLevelId: 'lv_2', height: 2.8 }) });
    const p = aplicar(s.project, ['w'], { topLevelId: null });
    const w = p.elements.w as Wall;
    expect(w.topLevelId).toBeNull();
    expect(w.topOffset).toBe(0);
    expect(w.height).toBe(3);
    expect(wallTopElevation(p, w)).toBe(6);
  });

  it('trocar de nível zera o deslocamento do topo; manter o nível preserva', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: wall('w', 'lv_1', { topLevelId: 'lv_2', topOffset: 0.5 }) });
    const mesmo = setWallTop(s.project, ['w'], { topLevelId: 'lv_2' });
    expect(mesmo.ok && mesmo.patches.w!.topOffset).toBe(0.5);
    const outro = setWallTop(s.project, ['w'], { topLevelId: 'lv_3' });
    expect(outro.ok && outro.patches.w!.topOffset).toBe(0);
    expect(outro.ok && outro.patches.w!.topLevelId).toBe('lv_3');
  });

  it('nível de topo inexistente é level-missing', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: wall('w', 'lv_1', { topLevelId: 'lv_x' }) });
    expect(wallTopIssue(s.project, s.project.elements.w as Wall)).toBe('level-missing');
    expect(setWallTop(s.project, ['w'], { topLevelId: 'lv_x' })).toEqual({ ok: false, id: 'w', issue: 'level-missing' });
  });
});
