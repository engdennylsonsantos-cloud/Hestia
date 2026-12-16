import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeLevel, makeWall, type Dimension, type Project } from '@hestia/model';
import { cotasSecaoAutomaticasSubstituidas, cotasVerticaisSecao } from './autoCotasSecao.ts';

/** D-12: corte longitudinal de dois pavimentos com uma porta no térreo e uma janela no superior. */

function projeto(): { p: Project; viewId: string } {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_1', name: 'Superior', elevation: 3 }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w0', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 3 }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 3 }) });
  s.exec({ type: 'addOpening', opening: { id: 'p1', kind: 'door', typeId: 'ot_p90', hostId: 'w0', offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  s.exec({ type: 'addOpening', opening: { id: 'j1', kind: 'window', typeId: 'ot_j120', hostId: 'w1', offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  s.exec({ type: 'addView', view: { id: 'corte', name: 'Corte', kind: 'section', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, depth: 2 } });
  return { p: s.project, viewId: 'corte' };
}

const comp = (d: Dimension): number => Math.round(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) * 1000) / 1000;

describe('D-12: cotas verticais automáticas de cortes e elevações', () => {
  it('cadeia de níveis: alturas entre níveis (1:100, 10 mm de papel = 1,00 m do elemento mais saliente)', () => {
    const { p, viewId } = projeto();
    const view = p.views.find((v) => v.id === viewId)!;
    const cotas = cotasVerticaisSecao(p, view, { niveis: true, vaos: false, lado: 'direita' });
    expect(cotas).toHaveLength(1);
    expect(cotas[0]).toMatchObject({ id: 'auto-sec-corte-direita-niveis-0', mode: 'vertical' });
    expect(comp(cotas[0]!)).toBe(3);
    // Ponto medido na borda direita da geometria (t = 4) e linha deslocada 1,00 m para a direita (offset negativo).
    expect(cotas[0]!.a.x).toBeCloseTo(4, 6);
    expect(cotas[0]!.a.y).toBeCloseTo(0, 6);
    expect(cotas[0]!.b.y).toBeCloseTo(3, 6);
    expect(cotas[0]!.offset).toBeCloseTo(-1, 6);
  });

  it('cadeia de vãos: peitoril e verga dos vãos visíveis, com os níveis como origem', () => {
    const { p, viewId } = projeto();
    const view = p.views.find((v) => v.id === viewId)!;
    const cotas = cotasVerticaisSecao(p, view, { lado: 'direita' });
    const vaos = cotas.filter((d) => d.id.includes('-vaos-'));
    // 0 → 2,10 (porta), 2,10 → 3,00 (nível), 3,00 → 4,10 (peitoril), 4,10 → 5,30 (janela).
    expect(vaos.map(comp)).toEqual([2.1, 0.9, 1.1, 1.2]);
    const niveis = cotas.filter((d) => d.id.includes('-niveis-'));
    expect(niveis.map(comp)).toEqual([3]);
    // As duas cadeias ficam no mesmo lado, cada uma numa linha (a interna começa a 1,00 m; a externa avança 0,70 m).
    for (const d of vaos) expect(d.offset).toBeCloseTo(-1, 6);
    for (const d of niveis) expect(d.offset).toBeCloseTo(-1.7, 6);
  });

  it('configurável: lado esquerdo, escala e desligar uma das cadeias', () => {
    const { p, viewId } = projeto();
    const view = p.views.find((v) => v.id === viewId)!;
    const esquerda = cotasVerticaisSecao(p, view, { niveis: true, vaos: false, lado: 'esquerda', escala: 50, offsetMm: 10 });
    expect(esquerda).toHaveLength(1);
    expect(esquerda[0]!.offset).toBeCloseTo(0.5, 6);
    expect(esquerda[0]!.a.x).toBeCloseTo(0, 6);
    const ambos = cotasVerticaisSecao(p, view, { niveis: true, vaos: false, lado: 'ambos' });
    expect(ambos.map((d) => d.id)).toEqual(['auto-sec-corte-esquerda-niveis-0', 'auto-sec-corte-direita-niveis-0']);
    const sem = cotasVerticaisSecao(p, view, { niveis: false, vaos: false });
    expect(sem).toEqual([]);
  });

  it('funciona em elevação (vãos visíveis sem corte) e substitui só as automáticas da própria vista', () => {
    const { p } = projeto();
    const elev = { id: 'elev', name: 'Fachada', kind: 'elevation' as const, a: { x: 0, y: -2 }, b: { x: 4, y: -2 }, depth: 4 };
    const cotas = cotasVerticaisSecao(p, elev, { lado: 'esquerda' });
    expect(cotas.some((d) => d.id.includes('-vaos-'))).toBe(true);
    const existentes: Dimension[] = [
      ...cotas,
      { id: 'auto-sec-outra-vaos-0', a: { x: 0, y: 0 }, b: { x: 0, y: 1 }, offset: 0.5 },
      { id: 'manual', a: { x: 0, y: 0 }, b: { x: 0, y: 1 }, offset: 0.5 },
    ];
    expect(cotasSecaoAutomaticasSubstituidas(existentes, 'elev')).toEqual(cotas.map((d) => d.id));
  });
});
