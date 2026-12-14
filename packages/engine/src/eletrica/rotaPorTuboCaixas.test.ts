import { createEmptyProject, makeWall, ProjectStore, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { planejarRotasDoTubo, type RotaDoTubo } from './rotaPorTubo.ts';

/*
 * Eletroduto RÍGIDO: curvas de 90° e de 45° (inclusive 2 x 45° e 45° + reto no chanfro) e, quando nenhuma combinação serve ao ângulo
 * (30°, 120°...) ou a soma das curvas entre duas caixas passa de 270°, CAIXA DE PASSAGEM no vértice (o tubo chega reto e sai reto).
 * Os ângulos esperados são os das paredes de cada cena, contados à mão.
 */

function projeto(paredes: Array<[number, number, number, number]>): Project {
  const store = new ProjectStore(createEmptyProject('t'));
  paredes.forEach(([ax, ay, bx, by], i) =>
    store.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a: { x: ax, y: ay }, b: { x: bx, y: by }, height: 2.8 }) }),
  );
  return store.project;
}

const graus = (a: readonly number[], b: readonly number[], c: readonly number[]): number => {
  const u = [b[0]! - a[0]!, b[1]! - a[1]!];
  const v = [c[0]! - b[0]!, c[1]! - b[1]!];
  const d = (u[0]! * v[0]! + u[1]! * v[1]!) / (Math.hypot(u[0]!, u[1]!) * Math.hypot(v[0]!, v[1]!));
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
};
const desvios = (r: RotaDoTubo): number[] => r.pontos.slice(1, -1).map((q, i) => graus(r.pontos[i]!, q, r.pontos[i + 2]!));

const RIGIDO = { flexivel: false, curva45: true, caixas: true } as const;

describe('rígido: curvas de 90° e 45° e caixa de passagem de ângulo', () => {
  it('chanfro a 45°: usa a curva de 45° (duas de 45° e trecho reto), sem caixa', () => {
    const p = projeto([[0, 0, 3, 0], [3, 0, 5, 2], [5, 2, 5, 5]]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [2.04, 0.067, 0.3], direcao: [1, 0, 0] }, { xyz: [4.933, 2.96, 0.3], direcao: [0, -1, 0] }, RIGIDO);
    expect(r.length).toBeGreaterThan(0);
    expect(r[0]!.caixas ?? []).toEqual([]);
    desvios(r[0]!).forEach((d) => expect(Math.abs(d - 45) < 1e-3 || Math.abs(d - 90) < 1e-3).toBe(true));
    expect(desvios(r[0]!).some((d) => Math.abs(d - 45) < 1e-3)).toBe(true);
  });

  it('parede a 30°: nenhuma combinação de 90° e 45° serve, então entra caixa de passagem de 30° no vértice', () => {
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    const p = projeto([[0, 0, 3, 0], [3, 0, 3 + 3 * c, 3 * s]]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [1.5, 0.0, 0.3], direcao: [1, 0, 0] }, { xyz: [3 + 2 * c, 2 * s, 0.3], direcao: [-c, -s, 0] }, RIGIDO);
    expect(r.length).toBeGreaterThan(0);
    const cx = r[0]!.caixas ?? [];
    expect(cx.length).toBe(1);
    expect(Math.abs(cx[0]!.angulo)).toBeCloseTo(30, 3);
    expect(r[0]!.pontos[cx[0]!.indice]![0]).toBeCloseTo(3, 1);
  });

  it('parede a 120°: caixa de passagem de 120° no vértice (tubo reto dos dois lados)', () => {
    const c = Math.cos((2 * Math.PI) / 3);
    const s = Math.sin((2 * Math.PI) / 3);
    const p = projeto([[0, 0, 3, 0], [3, 0, 3 + 3 * c, 3 * s]]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [1.5, 0.0, 0.3], direcao: [1, 0, 0] }, { xyz: [3 + 2 * c, 2 * s, 0.3], direcao: [-c, -s, 0] }, RIGIDO);
    expect(r.length).toBeGreaterThan(0);
    const cx = r[0]!.caixas ?? [];
    expect(cx.length).toBe(1);
    expect(Math.abs(cx[0]!.angulo)).toBeCloseTo(120, 3);
  });

  it('soma das curvas acima de 270° entre duas caixas: a quarta curva vira caixa de passagem', () => {
    const p = projeto([[0, 0, 4, 0], [4, 0, 4, 4], [4, 4, 0, 4], [0, 4, 0, 1], [0, 1, 2, 1]]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [1, 0, 0.3], direcao: [1, 0, 0] }, { xyz: [1.6, 1, 0.3], direcao: [-1, 0, 0] }, RIGIDO);
    expect(r.length).toBeGreaterThan(0);
    const cx = r[0]!.caixas ?? [];
    expect(cx.length).toBe(1);
    expect(Math.abs(cx[0]!.angulo)).toBeCloseTo(90, 3);
    // Caixas só entram quando o tipo pede: sem a opção, o planejador não as marca (comportamento anterior).
    const sem = planejarRotasDoTubo(p, 'lv_0', { xyz: [1, 0, 0.3], direcao: [1, 0, 0] }, { xyz: [1.6, 1, 0.3], direcao: [-1, 0, 0] }, { flexivel: false, curva45: true });
    expect(sem[0]?.caixas ?? []).toEqual([]);
  });
});
