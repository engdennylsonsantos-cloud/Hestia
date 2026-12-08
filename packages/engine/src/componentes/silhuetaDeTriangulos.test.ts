import { describe, expect, it } from 'vitest';
import type { CorpoResolvido, PerfilResolvido } from './corposTipos.ts';
import { projetarCorposAlemDoPlano, projetarCorposElevacao } from './cortarCorpos.ts';
import { projetarCorposPlanta } from './projecaoCorposPlanta.ts';
import { GRADE_FINA, gradeDaSilhueta, silhuetaDeAneis } from './silhuetaDeTriangulos.ts';

const IDENTIDADE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const M4 = (tx = 0, ty = 0, tz = 0): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1];

function circulo(r: number, lados: number): PerfilResolvido {
  const externo: number[] = [];
  for (let i = 0; i < lados; i++) {
    const a = (2 * Math.PI * i) / lados;
    externo.push(r * Math.cos(a), r * Math.sin(a));
  }
  return { externo, furos: [] };
}

function tubo(lados = 48, comprimento = 0.6): CorpoResolvido[] {
  return [{ id: 'c', nome: 'c', indice: 1, papel: 'generico', forma: { tipo: 'extrusao', perfil: circulo(0.05, lados), comprimento }, origem: [0, 0, 0], rotacao: IDENTIDADE, vazio: false, material: null, detalhe3d: null, vistas: null, grupo: null }];
}

const area = (p: number[]): number => {
  let s = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += p[2 * i]! * p[2 * j + 1]! - p[2 * j]! * p[2 * i + 1]!; }
  return Math.abs(s / 2);
};
const caixa = (p: number[]): [number, number, number, number] => {
  const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

describe('silhuetaDeAneis', () => {
  it('dois quadrados que dividem uma aresta viram um único contorno', () => {
    const q = (x: number) => [{ x, y: 0 }, { x: x + 1, y: 0 }, { x: x + 1, y: 1 }, { x, y: 1 }];
    const r = silhuetaDeAneis([q(0), q(1)], GRADE_FINA);
    expect(r).toHaveLength(1);
    expect(area(r[0]!)).toBeCloseTo(2, 6);
  });

  it('a malha pequena usa grade fina e a grande, a grossa', () => {
    expect(gradeDaSilhueta(100)).toBe(GRADE_FINA);
    expect(gradeDaSilhueta(100_000)).toBeGreaterThan(GRADE_FINA);
  });
});

describe('silhueta de corpos em cache (translação só desloca)', () => {
  it('elevação de um tubo deitado tem a área do retângulo diâmetro × comprimento', () => {
    const [flat] = projetarCorposElevacao(tubo(), 'y');
    expect(area(flat!)).toBeCloseTo(0.1 * 0.6, 2);
  });

  it('além do plano: instância deslocada tem o mesmo contorno, só movido, e o resultado repetido é igual', () => {
    const corpos = tubo();
    const plano = { origem: [0, -1, 0] as [number, number, number], normal: [0, 1, 0] as [number, number, number] };
    const base = projetarCorposAlemDoPlano(corpos, plano, 5, M4());
    const movida = projetarCorposAlemDoPlano(corpos, plano, 5, M4(2, 0, 3));
    expect(base).toHaveLength(1);
    expect(movida).toHaveLength(1);
    expect(area(movida[0]!)).toBeCloseTo(area(base[0]!), 9);
    const [a0, b0, a1, b1] = caixa(base[0]!);
    const [c0, d0, c1, d1] = caixa(movida[0]!);
    const dx = c0 - a0;
    expect(Math.abs(dx)).toBeCloseTo(2, 6);
    expect(c1 - a1).toBeCloseTo(dx, 9);
    expect(d0 - b0).toBeCloseTo(3, 9);
    expect(d1 - b1).toBeCloseTo(3, 9);
    expect(projetarCorposAlemDoPlano(corpos, plano, 5, M4())).toEqual(base);
  });

  it('planta: o contorno da peça deslocada é o da peça na origem somado à translação', () => {
    const corpos = tubo();
    const a = projetarCorposPlanta(corpos, 'fine', M4());
    const b = projetarCorposPlanta(corpos, 'fine', M4(1.5, -0.5, 0));
    expect(a.length).toBeGreaterThan(0);
    const [x0, y0] = caixa(a[0]!);
    const [x1, y1] = caixa(b[0]!);
    expect(x1 - x0).toBeCloseTo(1.5, 9);
    expect(y1 - y0).toBeCloseTo(-0.5, 9);
  });
});
