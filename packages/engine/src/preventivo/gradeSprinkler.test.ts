import { describe, expect, it } from 'vitest';
import { makeRoom, makeWall, createEmptyProject, ProjectStore } from '@hestia/model';
import { alturaBaseDoBicoMm, planejarGrade } from './gradeSprinkler.ts';
import { salaIsolada } from './fixturePreventivo.ts';

/* Ficha M96: planejar a grade de chuveiros. 6 x 6 m dá 4; 3 x 2 m dá 1 no centro; L descarta pontos fora; a nota muda a grade. */

describe('planejarGrade', () => {
  it('sala de 6 x 6 m, espaçamento 3000: 4 chuveiros a 1500 mm das paredes', () => {
    const plano = planejarGrade(salaIsolada(6, 6).project, 'lv_0', 'sala');
    expect(plano.posicoes).toHaveLength(4);
    const xs = plano.posicoes.map(([x]) => x).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(1.5, 6);
    expect(xs[3]).toBeCloseTo(4.5, 6);
    expect(plano.margemMm).toBe(1500);
    expect(plano.avisos).toEqual([]);
  });

  it('sala de 3 x 2 m: 1 chuveiro no centro', () => {
    const plano = planejarGrade(salaIsolada(3, 2).project, 'lv_0', 'sala');
    expect(plano.posicoes).toHaveLength(1);
    expect(plano.posicoes[0]![0]).toBeCloseTo(1.5, 6);
    expect(plano.posicoes[0]![1]).toBeCloseTo(1, 6);
  });

  it('sala de 10 x 4 m: o passo nunca passa do espaçamento máximo e a margem respeita o limite', () => {
    const plano = planejarGrade(salaIsolada(10, 4).project, 'lv_0', 'sala');
    const xs = [...new Set(plano.posicoes.map(([x]) => Math.round(x * 1e6)))].sort((a, b) => a - b).map((x) => x / 1e6);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeLessThanOrEqual(3 + 1e-6);
    expect(xs[0]).toBeCloseTo(1.5, 6);
    expect(xs[xs.length - 1]).toBeCloseTo(8.5, 6);
  });

  it('espaçamento menor pela opção ou pela nota gera mais pontos', () => {
    const s = salaIsolada(6, 6);
    expect(planejarGrade(s.project, 'lv_0', 'sala', { espacamentoMm: 2000 }).posicoes.length).toBeGreaterThan(4);
    const p = { ...s.project, notasProjeto: { 'incendio.sprinkler.espacamentoMax': { valor: 2000 } } };
    expect(planejarGrade(p, 'lv_0', 'sala').posicoes.length).toBeGreaterThan(4);
  });

  it('ambiente em L: descarta pontos fora do contorno e avisa', () => {
    const s = new ProjectStore(createEmptyProject('t'));
    const l: Array<[number, number]> = [[0, 0], [0, 6], [2, 6], [2, 2], [6, 2], [6, 0]];
    l.forEach(([x, y], i) => { const [bx, by] = l[(i + 1) % l.length]!; s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a: { x, y }, b: { x: bx, y: by }, locationLine: 'finishInterior' }) }); });
    s.exec({ type: 'addRoom', room: makeRoom({ id: 'l', levelId: 'lv_0', name: 'L', number: '1', point: { x: 1, y: 1 } }) });
    const plano = planejarGrade(s.project, 'lv_0', 'l');
    expect(plano.avisos).toContain('ambiente_nao_retangular');
    expect(plano.posicoes.length).toBeGreaterThan(0);
    for (const [x, y] of plano.posicoes) expect(x < 2 || y < 2).toBe(true);
  });

  it('ambiente inexistente e espaçamento inválido: sem pontos e com aviso, sem lançar', () => {
    const s = salaIsolada(6, 6);
    expect(planejarGrade(s.project, 'lv_0', 'nao_existe')).toMatchObject({ posicoes: [], avisos: ['espaco_inexistente'] });
    expect(planejarGrade(s.project, 'lv_0', 'sala', { espacamentoMm: 0 }).avisos).toEqual(['espacamento_invalido']);
  });
});

describe('alturaBaseDoBicoMm', () => {
  it('pé-direito 2,6 m: 2600 − 150 (forro) − 90 (bico) = 2360 mm; muda com a nota do forro', () => {
    const p = createEmptyProject('t');
    expect(alturaBaseDoBicoMm(p, 2.6)).toBe(2360);
    expect(alturaBaseDoBicoMm({ ...p, notasProjeto: { 'incendio.sprinkler.distanciaForro': { valor: 300 } } }, 2.6)).toBe(2210);
  });
});
