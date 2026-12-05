import type { Vec2 } from '@hestia/geom';

/** Projeção de um polígono convexo sobre um eixo. */
function projecao(p: readonly Vec2[], ax: Vec2): [number, number] {
  let mn = Infinity;
  let mx = -Infinity;
  for (const v of p) {
    const d = v.x * ax.x + v.y * ax.y;
    if (d < mn) mn = d;
    if (d > mx) mx = d;
  }
  return [mn, mx];
}

/**
 * Penetração (m) entre dois polígonos convexos pelo eixo de separação (SAT): menor sobreposição entre todas as normais das
 * arestas; 0 quando se afastam. Serve para contar "quanto um móvel entra no arco da porta" sem se enganar com roçadas.
 */
export function penetracao(a: readonly Vec2[], b: readonly Vec2[]): number {
  let menor = Infinity;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 1e-9) continue;
      const ax = { x: -(q.y - p.y) / L, y: (q.x - p.x) / L };
      const [a0, a1] = projecao(a, ax);
      const [b0, b1] = projecao(b, ax);
      const ov = Math.min(a1, b1) - Math.max(a0, b0);
      if (ov <= 0) return 0;
      if (ov < menor) menor = ov;
    }
  }
  return Number.isFinite(menor) ? menor : 0;
}

/** Distância (m) de um ponto, andando na direção `d` (unitária), até o primeiro segmento; `Infinity` se nenhum. */
export function distanciaAoSegmento(o: Vec2, d: Vec2, segmentos: ReadonlyArray<readonly [Vec2, Vec2]>): number {
  let melhor = Infinity;
  for (const [p, q] of segmentos) {
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const den = d.x * ey - d.y * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((p.x - o.x) * ey - (p.y - o.y) * ex) / den;
    const u = ((p.x - o.x) * d.y - (p.y - o.y) * d.x) / den;
    if (t >= -1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < melhor) melhor = Math.max(0, t);
  }
  return melhor;
}

export const arestasDoAnel = (r: readonly Vec2[]): Array<[Vec2, Vec2]> => r.map((p, i) => [p, r[(i + 1) % r.length]!]);

/**
 * Lados do retângulo de um móvel (cantos na ordem de `MovelResumo.retangulo`: frente, direita, fundo, esquerda), cada um com a
 * normal que sai do móvel e o ponto a 25, 50 e 75 % do lado.
 */
export function ladosDoRetangulo(r: readonly [Vec2, Vec2, Vec2, Vec2]): Array<{ nome: 'frente' | 'direita' | 'fundo' | 'esquerda'; normal: Vec2; amostras: Vec2[] }> {
  const cx = (r[0].x + r[1].x + r[2].x + r[3].x) / 4;
  const cy = (r[0].y + r[1].y + r[2].y + r[3].y) / 4;
  const nomes = ['frente', 'direita', 'fundo', 'esquerda'] as const;
  return nomes.map((nome, i) => {
    const p = r[i]!;
    const q = r[(i + 1) % 4]!;
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    let n = { x: (q.y - p.y) / L, y: -(q.x - p.x) / L };
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    if ((mx - cx) * n.x + (my - cy) * n.y < 0) n = { x: -n.x, y: -n.y };
    return { nome, normal: n, amostras: [0.25, 0.5, 0.75].map((t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })) };
  });
}
