import { intersection, type Vec2 } from '@hestia/geom';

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

/** O anel é convexo (todas as voltas no mesmo sentido, tolerando pontos colineares)? */
export function ehConvexo(r: readonly Vec2[]): boolean {
  let sinal = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    const c = r[(i + 2) % r.length]!;
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-9) continue;
    const s = Math.sign(z);
    if (sinal === 0) sinal = s;
    else if (s !== sinal) return false;
  }
  return true;
}

/**
 * Penetração (m) de um polígono convexo `a` num contorno qualquer `c`. Contorno convexo: eixo de separação (SAT). Contorno
 * côncavo (escada em L, leque, caracol, livre): o SAT enxerga o fecho convexo e inventa sobreposição sobre o vazio da
 * reentrância; aí vale o recorte de polígonos, e a penetração é a menor dimensão da caixa da interseção (zero se a área
 * da interseção for desprezível, abaixo de 2 centímetros quadrados).
 */
export function penetracaoContorno(a: readonly Vec2[], c: readonly Vec2[]): number {
  if (ehConvexo(c)) return penetracao(a, c);
  const inter = intersection([[a.map((p) => ({ x: p.x, y: p.y }))]], [[c.map((p) => ({ x: p.x, y: p.y }))]]);
  let area = 0;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const poly of inter) {
    poly.forEach((ring, k) => {
      let s = 0;
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]!;
        const q = ring[(i + 1) % ring.length]!;
        s += p.x * q.y - q.x * p.y;
        if (k === 0) {
          x0 = Math.min(x0, p.x);
          x1 = Math.max(x1, p.x);
          y0 = Math.min(y0, p.y);
          y1 = Math.max(y1, p.y);
        }
      }
      area += (k === 0 ? 1 : -1) * Math.abs(s) / 2;
    });
  }
  if (area < 0.02 * 0.01) return 0;
  return Math.min(x1 - x0, y1 - y0);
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
