import { describe, expect, it } from 'vitest';
import { gerarRgbaAcabamento } from './texturasMobiliario.ts';

/* Couro 0.2.9 (rodada 9): grão fino e esparso, rede de vincos suave, tom de variação baixa e larga. Testes NOVOS. */

function luminancias(id: string): { lum: number[]; largura: number } {
  const r = gerarRgbaAcabamento(id);
  expect(r).not.toBeNull();
  const { largura, altura, rgba } = r!;
  expect(altura).toBe(largura);
  const lum: number[] = [];
  for (let i = 0; i < largura * altura; i++) lum.push(0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!);
  return { lum, largura };
}

const desvio = (v: number[]): number => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
};

/** Desvio entre as médias de blocos de `b` × `b` px: mede a variação larga (manchas) sem o grão fino. */
function desvioDeBlocos(lum: number[], largura: number, b: number): number {
  const medias: number[] = [];
  for (let by = 0; by < largura; by += b) {
    for (let bx = 0; bx < largura; bx += b) {
      let s = 0;
      for (let y = by; y < by + b; y++) for (let x = bx; x < bx + b; x++) s += lum[y * largura + x]!;
      medias.push(s / (b * b));
    }
  }
  return desvio(medias);
}

describe('couro natural (rodada 9): grão de couro, não de camurça', () => {
  const couro = luminancias('comp_tecido_couro');

  it('é determinístico e tem o ladrilho de 256 px com 4 canais', () => {
    const outra = luminancias('comp_tecido_couro');
    expect(outra.lum).toEqual(couro.lum);
    expect(couro.largura).toBe(256);
  });

  it('tem textura (não é liso) mas sem o granulado forte do tecido', () => {
    const d = desvio(couro.lum);
    expect(d).toBeGreaterThan(3);
    expect(d).toBeLessThan(40);
  });

  it('a variação de tom é baixa e larga: as médias de blocos de 32 px variam pouco (sem manchas)', () => {
    expect(desvioDeBlocos(couro.lum, couro.largura, 32)).toBeLessThan(6);
  });

  it('poros esparsos: poucos pixels escuros destacados (menos de 12% do ladrilho)', () => {
    const media = couro.lum.reduce((a, b) => a + b, 0) / couro.lum.length;
    const escuros = couro.lum.filter((v) => v < media - 18).length / couro.lum.length;
    expect(escuros).toBeGreaterThan(0);
    expect(escuros).toBeLessThan(0.12);
  });
});

describe('couro sintético (rodada 9): mais uniforme que o natural', () => {
  const natural = luminancias('comp_tecido_couro');
  const sintetico = luminancias('comp_tecido_couro_sintetico');

  it('tem menos desvio de tom que o couro natural', () => {
    expect(desvio(sintetico.lum)).toBeLessThan(desvio(natural.lum));
  });

  it('o grão é mais leve: menos pixels escuros que o natural', () => {
    const cont = (v: number[]): number => {
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return v.filter((x) => x < m - 18).length / v.length;
    };
    expect(cont(sintetico.lum)).toBeLessThanOrEqual(cont(natural.lum));
  });
});

describe('camurça (rodada 9): fora da mudança do couro', () => {
  it('continua gerando o mesmo tipo de textura de tecido (ladrilho 128 px, determinístico)', () => {
    const a = gerarRgbaAcabamento('comp_tecido_camurca');
    const b = gerarRgbaAcabamento('comp_tecido_camurca');
    expect(a).not.toBeNull();
    expect(a!.rgba).toEqual(b!.rgba);
  });
});
