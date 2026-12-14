import { describe, expect, it } from 'vitest';
import { sectionMarkGeometry, sectionMarkLookOf, SECTION_CUT_SCALE, SECTION_CUT_TEXT_MM, SECTION_TEXT_MM } from './sectionView.ts';

/** Raio da bolha do corte ANTES da redução (fórmula original, corpo de texto de 2,5 mm), em mm de papel. */
function raioOriginalMm(label: string, sheet: string, textMm = 2.5): number {
  const split = textMm * 0.55;
  const fit = (s: string): number => Math.hypot((s.length * textMm * 0.58) / 2, split + textMm / 2) + 0.5;
  return Math.max((textMm + 4.5) / 2, fit(label), fit(sheet));
}

const a = { x: 0, y: 0 };
const b = { x: 10, y: 0 };
const M_POR_MM = 0.1; // 1:100

describe('símbolo de corte na planta: 70% do tamanho anterior', () => {
  it('a bolha tem 70% do raio original (corte "A", prancha "-")', () => {
    const g = sectionMarkGeometry(a, b, 'section', 'A', M_POR_MM, undefined, false, undefined);
    expect(g.bubbles).toHaveLength(2);
    const esperado = raioOriginalMm('A', '-') * SECTION_CUT_SCALE * M_POR_MM;
    expect(SECTION_CUT_SCALE).toBe(0.7);
    for (const bub of g.bubbles) expect(bub.r).toBeCloseTo(esperado, 9);
  });

  it('a bandeira de direção e o traço-ponto também caem para 70%', () => {
    const g = sectionMarkGeometry(a, b, 'section', 'A', M_POR_MM);
    const rOrig = raioOriginalMm('A', '-') * M_POR_MM;
    const largura = (ring: { x: number; y: number }[]): number => Math.hypot(ring[2]!.x - ring[0]!.x, ring[2]!.y - ring[0]!.y);
    // base do triângulo = diâmetro vezes raiz de 2 (original: 2·r·√2)
    expect(largura(g.arrows[0]!)).toBeCloseTo(2 * rOrig * Math.SQRT2 * 0.7, 9);
    // primeiro traço: 4 mm de papel originais viram 2,8 mm (a linha começa na borda da bolha)
    const traco = g.segments.find((s) => Math.abs(s[0].y) < 1e-12 && Math.abs(s[1].y) < 1e-12 && s[0].x > 0.01 && Math.abs(s[1].x - s[0].x) > 0.1)!;
    expect(Math.abs(traco[1].x - traco[0].x)).toBeCloseTo(2.8 * M_POR_MM, 9);
  });

  it('o texto da identificação não cai a 70% (fica 2,1 mm): continua legível (>= 1,8 mm de papel) e cabe na bolha', () => {
    const look = sectionMarkLookOf('section');
    expect(look.textMm).toBe(SECTION_CUT_TEXT_MM);
    expect(look.textMm).toBeGreaterThanOrEqual(2.1);
    const g = sectionMarkGeometry(a, b, 'section', 'A', M_POR_MM);
    const r = g.bubbles[0]!.r;
    for (const l of g.labels) {
      // meia altura do corpo + deslocamento da linha, no eixo perpendicular, tem de caber no círculo
      const dy = Math.abs(l.at.y - g.bubbles[0]!.at.y) + (look.textMm * 0.7 * M_POR_MM) / 2;
      expect(dy).toBeLessThanOrEqual(r);
    }
  });

  it('identificação maior (nome longo) faz a bolha crescer, nunca o texto encolher', () => {
    const curto = sectionMarkGeometry(a, b, 'section', 'A', M_POR_MM).bubbles[0]!.r;
    const longo = sectionMarkGeometry(a, b, 'section', 'Corte 12', M_POR_MM).bubbles[0]!.r;
    expect(longo).toBeGreaterThan(curto);
  });

  it('a elevação NÃO muda: mesmo raio, mesmo texto padrão de 2,5 mm', () => {
    expect(sectionMarkLookOf('elevation').textMm).toBe(SECTION_TEXT_MM);
    const g = sectionMarkGeometry(a, b, 'elevation', 'A', M_POR_MM);
    const esperado = Math.max(raioOriginalMm('A', '-'), 9 / 2) * M_POR_MM;
    expect(g.bubbles[0]!.r).toBeCloseTo(esperado, 9);
  });
});
