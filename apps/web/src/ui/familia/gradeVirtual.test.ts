import { describe, expect, it } from 'vitest';
import { ALTURA_CARTAO, ESPACO_CARTAO, calcularJanelaGrade, colunasDaGrade, larguraDaColuna, posicaoDoItem, type MedidasGrade } from './gradeVirtual.ts';

const medidas = (extra: Partial<MedidasGrade> = {}): MedidasGrade => ({
  largura: 414,
  altura: 300,
  rolagem: 0,
  colunas: 3,
  alturaLinha: ALTURA_CARTAO,
  espaco: ESPACO_CARTAO,
  folga: 1,
  ...extra,
});

describe('grade virtual da Biblioteca (ficha h-busca)', () => {
  it('calcula as colunas pela largura, com no mínimo 118 px por cartão', () => {
    expect(colunasDaGrade(0)).toBe(1);
    expect(colunasDaGrade(118)).toBe(1);
    expect(colunasDaGrade(236)).toBe(1);
    expect(colunasDaGrade(242)).toBe(2);
    expect(colunasDaGrade(360)).toBe(2);
    expect(colunasDaGrade(414)).toBe(3);
    expect(larguraDaColuna(414, 3, 6)).toBeCloseTo(134, 6);
  });

  it('no topo monta só as linhas visíveis mais a folga, não a lista inteira', () => {
    const j = calcularJanelaGrade(318, medidas());
    expect(j.inicio).toBe(0);
    // 300 px cabem ~3 linhas; com a folga de 1 e a linha de borda, 5 linhas × 3 colunas.
    expect(j.fim).toBe(15);
    expect(j.fim).toBeLessThan(318);
  });

  it('rolar troca a janela e mantém a posição absoluta dos itens', () => {
    const j = calcularJanelaGrade(318, medidas({ rolagem: 1020 }));
    // 10 linhas de 102 px; com folga de 1 a janela começa na linha 9.
    expect(j.topo).toBe(9 * 102);
    expect(j.inicio).toBe(27);
    const pos = posicaoDoItem(j.inicio + 4, j, ALTURA_CARTAO, ESPACO_CARTAO);
    expect(pos.topo).toBe(10 * 102);
    expect(pos.esquerda).toBe(140);
    expect(pos.largura).toBeCloseTo(134, 6);
  });

  it('no fim da lista a janela não passa do total', () => {
    const j = calcularJanelaGrade(10, medidas({ rolagem: 0, altura: 2000 }));
    expect(j.fim).toBe(10);
    expect(j.inicio).toBe(0);
  });

  it('a altura total cobre todas as linhas (rolagem sem salto)', () => {
    const j = calcularJanelaGrade(10, medidas({ altura: 0 }));
    expect(j.alturaTotal).toBe(4 * ALTURA_CARTAO + 3 * ESPACO_CARTAO);
  });

  it('lista vazia devolve a janela vazia e altura zero', () => {
    const j = calcularJanelaGrade(0, medidas());
    expect(j).toMatchObject({ inicio: 0, fim: 0, topo: 0, alturaTotal: 0 });
  });

  it('largura ainda não medida (grade fechada) não quebra: uma coluna', () => {
    const j = calcularJanelaGrade(5, medidas({ largura: 0, colunas: colunasDaGrade(0) }));
    expect(j.colunas).toBe(1);
    expect(j.fim).toBe(5);
  });

  it('a janela é sempre um recorte menor que a lista para 318 famílias', () => {
    for (const rolagem of [0, 500, 2000, 5000]) {
      const j = calcularJanelaGrade(318, medidas({ rolagem }));
      expect(j.fim - j.inicio).toBeLessThan(40);
    }
  });
});
