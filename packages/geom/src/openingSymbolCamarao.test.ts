import { describe, expect, it } from 'vitest';
import { openingSymbolPaths, type OpeningSymbolInput, type OpeningSymbolStroke } from './openingSymbol.ts';

/** Camarão num vão de 2,40 m (ou 1,60 m no caso de 2 folhas) numa parede de 0,14 m. */
const base: OpeningSymbolInput = {
  kind: 'door',
  center: { x: 0, y: 0 },
  u: { x: 1, y: 0 },
  n: { x: 0, y: 1 },
  width: 2.4,
  thickness: 0.14,
  sHi: 0.07,
  sLo: -0.07,
  leaves: 6,
  plan: 'bifold',
  flipHand: false,
  flipFacing: false,
};

const sym = (over: Partial<OpeningSymbolInput>): OpeningSymbolStroke[] => openingSymbolPaths({ ...base, ...over });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

interface Caso {
  leaves: 2 | 4 | 6;
  width: number;
  painel: number;
}

const CASOS: Caso[] = [
  { leaves: 2, width: 1.6, painel: 0.8 },
  { leaves: 4, width: 2.4, painel: 0.6 },
  { leaves: 6, width: 2.4, painel: 0.4 },
];

describe('símbolo da camarão (bifold): pares dobrados por número de folhas', () => {
  it.each(CASOS)('$leaves folhas: $leaves segmentos (um V por par) de $painel m cada', ({ leaves, width, painel }) => {
    const s = sym({ leaves, width });
    expect(s).toHaveLength(leaves);
    expect(s.every((x) => x.weight === 1.3 && x.tone === 'ink' && !x.closed)).toBe(true);
    for (const traco of s) {
      expect(traco.pts).toHaveLength(2);
      expect(dist(traco.pts[0]!, traco.pts[1]!)).toBeCloseTo(painel, 9);
    }
  });

  it('2, 4 e 6 folhas desenham os V na face de abertura, com o vértice para o lado do giro', () => {
    for (const { leaves, width } of CASOS) {
      for (const traco of sym({ leaves, width })) {
        const s0 = traco.pts[0]!.y;
        const s1 = traco.pts[1]!.y;
        expect(Math.max(s0, s1)).toBeGreaterThan(0.07);
      }
    }
    const virado = sym({ leaves: 6, flipFacing: true });
    for (const traco of virado) expect(Math.min(traco.pts[0]!.y, traco.pts[1]!.y)).toBeLessThan(-0.07);
  });

  it('4 e 6 folhas são simétricas em relação ao eixo do vão (ponto a ponto)', () => {
    for (const leaves of [4, 6] as const) {
      const pontos = sym({ leaves }).flatMap((x) => x.pts);
      for (const p of pontos) {
        const espelho = pontos.some((q) => Math.abs(q.x + p.x) < 1e-9 && Math.abs(q.y - p.y) < 1e-9);
        expect(espelho, `ponto (${p.x}, ${p.y})`).toBe(true);
      }
    }
  });

  it('cada par ocupa um painel de largura na horizontal e fica dentro do vão, sem sobreposição', () => {
    for (const { leaves, width, painel } of CASOS) {
      const s = sym({ leaves, width });
      for (let k = 0; k < s.length; k += 2) {
        const xs = [...s[k]!.pts, ...s[k + 1]!.pts].map((p) => p.x);
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(painel, 9);
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(-width / 2 - 1e-9);
        expect(Math.max(...xs)).toBeLessThanOrEqual(width / 2 + 1e-9);
      }
    }
  });
});
