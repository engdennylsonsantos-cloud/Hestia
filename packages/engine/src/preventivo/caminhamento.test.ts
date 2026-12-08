import { createEmptyProject, makeRoom, makeWall, ProjectStore } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { caminhoAteOrigem, celulaDoPonto, distanciasAPartirDe, LIMITE_CELULAS } from './caminhamento.ts';
import { casaDeTresComodos } from './fixturePreventivo.ts';

/* Ficha M94: caminhamento (distância a pé). L-shape, parede com e sem porta, linha reta menor que a pé, limite de células. */

const dist = (g: ReturnType<typeof distanciasAPartirDe>, x: number, y: number): number => g.dist[celulaDoPonto(g, x, y)] ?? Number.NaN;

describe('distanciasAPartirDe', () => {
  it('sala retangular: distância cresce com o afastamento e é zero na partida', () => {
    const g = distanciasAPartirDe(casaDeTresComodos().project, 'lv_0', [[1, 1]]);
    expect(dist(g, 1, 1)).toBeLessThan(300);
    expect(dist(g, 3, 1)).toBeGreaterThan(1800);
    expect(dist(g, 3, 1)).toBeLessThan(2400);
    expect(g.passoAumentado).toBe(false);
  });

  it('parede SEM porta: o ambiente vizinho não é alcançado, mesmo encostado no extintor', () => {
    const g = distanciasAPartirDe(casaDeTresComodos().project, 'lv_0', [[4.5, 1]]);
    expect(Number.isFinite(dist(g, 4.5, 3))).toBe(true);
    expect(dist(g, 5.5, 1)).toBe(Infinity);
    expect(dist(g, 9, 6)).toBe(Infinity);
  });

  it('parede COM porta: o vizinho é alcançado e a distância a pé passa a da linha reta', () => {
    const g = distanciasAPartirDe(casaDeTresComodos({ portaDivisoriaY: 7, portaLesteX: 8 }).project, 'lv_0', [[1, 1]]);
    const aPe = dist(g, 9, 1);
    expect(Number.isFinite(aPe)).toBe(true);
    // Linha reta 8 m; indo pela porta em y = 7 m e pela da divisória leste (x = 8 m), o caminho passa de 12 m.
    expect(aPe).toBeGreaterThan(12000);
    expect(aPe).toBeLessThan(16500);
  });

  it('porta na divisória leste liga os dois ambientes da direita, não o da esquerda', () => {
    const g = distanciasAPartirDe(casaDeTresComodos({ portaLesteX: 8 }).project, 'lv_0', [[9, 1]]);
    expect(Number.isFinite(dist(g, 9, 7))).toBe(true);
    expect(dist(g, 1, 1)).toBe(Infinity);
  });

  it('ambiente em L: contorna o canto interno (maior que a linha reta)', () => {
    const s = new ProjectStore(createEmptyProject('t'));
    const l: Array<[number, number]> = [[0, 0], [0, 3], [1, 3], [1, 1], [4, 1], [4, 0]];
    l.forEach(([x, y], i) => {
      const [bx, by] = l[(i + 1) % l.length]!;
      s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a: { x, y }, b: { x: bx, y: by }, locationLine: 'finishInterior' }) });
    });
    s.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'L', number: '1', point: { x: 0.5, y: 0.5 } }) });
    const g = distanciasAPartirDe(s.project, 'lv_0', [[0.5, 2.8]]);
    const reta = Math.hypot(3.8 - 0.5, 0.5 - 2.8) * 1000;
    const aPe = dist(g, 3.8, 0.5);
    expect(Number.isFinite(aPe)).toBe(true);
    expect(aPe).toBeGreaterThan(reta * 1.1);
    expect(aPe).toBeLessThan(6500);
  });

  it('caminho de volta termina na origem e acompanha a porta', () => {
    const g = distanciasAPartirDe(casaDeTresComodos({ portaDivisoriaY: 7, portaLesteX: 8 }).project, 'lv_0', [[1, 1]]);
    const rota = caminhoAteOrigem(g, celulaDoPonto(g, 9, 1));
    expect(rota.length).toBeGreaterThan(20);
    const ultimo = rota[rota.length - 1]!;
    expect(Math.hypot(ultimo.x - 1, ultimo.y - 1)).toBeLessThan(0.4);
    expect(rota.some((q) => Math.abs(q.x - 5) < 0.2 && q.y > 6.3 && q.y < 7.7)).toBe(true);
  });

  it('nível sem ambiente, ponto fora e ponto não finito: não lança', () => {
    const vazio = createEmptyProject('t');
    expect(distanciasAPartirDe(vazio, 'lv_0', [[0, 0]]).nx).toBe(0);
    const g = distanciasAPartirDe(casaDeTresComodos().project, 'lv_0', [[-50, -50], [Number.NaN, 1]]);
    expect(g.pontosSemCelula).toBe(2);
    expect(g.dist.every((d) => d === Infinity)).toBe(true);
  });

  it('grade acima do limite aumenta o passo e avisa', () => {
    const g = distanciasAPartirDe(casaDeTresComodos().project, 'lv_0', [[1, 1]], { passoMm: 10 });
    expect(g.passoAumentado).toBe(true);
    expect(g.nx * g.ny).toBeLessThanOrEqual(LIMITE_CELULAS * 1.2);
  });
});
