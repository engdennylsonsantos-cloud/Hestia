import { describe, expect, it } from 'vitest';
import { makeEnv, P, tool } from './testEnv.ts';

function click(t: ReturnType<typeof tool>, x: number, y: number): void {
  t.move(P(x, y));
  t.click(P(x, y));
}

describe('ferramenta Corte: Orto (F8) e Polar (F10) na criação', () => {
  it('ortogonal trava o segundo clique e os cliques seguintes no ponto anterior', () => {
    const ctx = makeEnv();
    ctx.options.orthoLock = true;
    const t = tool('section', ctx.env);
    click(t, 0, 0);
    click(t, 3, 0.4);
    const v = ctx.store.project.views[0]!;
    expect(v.b.x).toBeCloseTo(3, 6);
    expect(v.b.y).toBeCloseTo(0, 6);
    click(t, 3.2, 2.8);
    const v2 = ctx.store.project.views[0]!;
    expect(v2.b.x).toBeCloseTo(3, 6);
    expect(v2.b.y).toBeCloseTo(2.8, 6);
    expect(v2.vertices).toEqual([{ x: 3, y: 0 }]);
  });

  it('polar trava o segundo clique nos múltiplos do incremento', () => {
    const ctx = makeEnv();
    ctx.options.angleMode = { ortho: false, polar: true, polarIncrementDeg: 45 };
    const t = tool('section', ctx.env);
    click(t, 0, 0);
    click(t, 2, 2.1);
    const v = ctx.store.project.views[0]!;
    expect(v.b.x).toBeCloseTo(2.05, 6);
    expect(v.b.y).toBeCloseTo(2.05, 6);
  });
});
