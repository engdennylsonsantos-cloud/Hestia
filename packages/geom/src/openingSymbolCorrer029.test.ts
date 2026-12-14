import { describe, expect, it } from 'vitest';
import { openingSymbolPaths, type OpeningSymbolInput } from './openingSymbol.ts';

const base: OpeningSymbolInput = {
  kind: 'door',
  center: { x: 0, y: 0 },
  u: { x: 1, y: 0 },
  n: { x: 0, y: 1 },
  width: 3.2,
  thickness: 0.14,
  sHi: 0.07,
  sLo: -0.07,
  leaves: 4,
  plan: 'sliding',
  flipHand: false,
  flipFacing: false,
};

describe('símbolo de planta da porta de correr: 2, 3, 4 e 6 folhas', () => {
  it('2, 3, 4 e 6 folhas desenham N painéis fechados, em faces alternadas, mais a seta', () => {
    for (const n of [2, 3, 4, 6] as const) {
      const s = openingSymbolPaths({ ...base, leaves: n });
      const paineis = s.filter((x) => x.closed);
      expect(paineis, String(n)).toHaveLength(n);
      expect(s.length, String(n)).toBe(n + 2);
      for (let k = 0; k < paineis.length; k++) {
        const ys = paineis[k]!.pts.map((p) => p.y);
        const xs = paineis[k]!.pts.map((p) => p.x);
        expect(Math.min(...xs), `${n} painel ${k}`).toBeGreaterThanOrEqual(-1.6 - 1e-9);
        expect(Math.max(...xs), `${n} painel ${k}`).toBeLessThanOrEqual(1.6 + 1e-9);
        // Faces alternadas: par na face de cima (y = sHi), ímpar na de baixo (y = sLo).
        const face = k % 2 === 0 ? 0.07 : -0.07;
        const perto = ys.some((y) => Math.abs(y - face) < 1e-9);
        expect(perto, `${n} painel ${k}`).toBe(true);
      }
      expect(s.filter((x) => !x.closed && x.weight === 0.8).length, String(n)).toBe(2);
    }
  });

  it('com 2 folhas o desenho continua o de sempre (painéis em ±0,2 da largura)', () => {
    const s = openingSymbolPaths({ ...base, width: 2, leaves: 2 });
    const paineis = s.filter((x) => x.closed);
    const xs0 = paineis[0]!.pts.map((p) => p.x);
    const xs1 = paineis[1]!.pts.map((p) => p.x);
    expect(Math.min(...xs0)).toBeCloseTo(-1, 9);
    expect(Math.max(...xs0)).toBeCloseTo(0.2, 9);
    expect(Math.min(...xs1)).toBeCloseTo(-0.2, 9);
    expect(Math.max(...xs1)).toBeCloseTo(1, 9);
  });
});
