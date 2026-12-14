import { describe, expect, it } from 'vitest';
import { LIGHT } from './types.ts';
import { sectionMarkOps } from './sectionMarks.ts';

describe('marca de corte na planta e na prancha: tamanho', () => {
  const m = sectionMarkOps({ a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, label: 'A' }, LIGHT, { scale: 100 });
  it('rótulos em corpo legível (>= 1,8 mm de papel) e a bolha com metade do raio de antes (1,75 mm de papel)', () => {
    expect(m.labels.length).toBe(4);
    for (const l of m.labels) expect(l.papel?.fontMm ?? 0).toBeGreaterThanOrEqual(1.8);
    const bolha = m.strokes.find((s) => s.closed && s.pts.length === 32)!;
    const xs = bolha.pts.map((p) => p.x);
    const diametroM = Math.max(...xs) - Math.min(...xs);
    // raio original de 3,5 mm de papel em 1:100 = 0,35 m; agora a metade
    expect(diametroM / 2).toBeCloseTo(0.175, 3);
  });
  it('a escala da vista é proporcional: em 1:50 o raio é a metade do de 1:100', () => {
    const m50 = sectionMarkOps({ a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, label: 'A' }, LIGHT, { scale: 50 });
    const raio = (o: typeof m): number => { const xs = o.strokes.find((s) => s.closed && s.pts.length === 32)!.pts.map((p) => p.x); return (Math.max(...xs) - Math.min(...xs)) / 2; };
    expect(raio(m50)).toBeCloseTo(raio(m) / 2, 6);
  });
});
