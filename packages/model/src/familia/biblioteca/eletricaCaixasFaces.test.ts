import { describe, expect, it } from 'vitest';
import { familiaDaBiblioteca } from './index.ts';

/*
 * Decisão do dono (11/12): a caixa de embutir tem furos para romper em TODAS as faces. As entradas laterais `a` e `b` são as dos
 * projetos antigos (mesmos ids, posições e direções); `c`, `d` e `e` são topo, base e fundo. As posições são literais da família,
 * não contas do código testado.
 */

const CAIXAS = ['fam_caixa_4x2', 'fam_caixa_4x4', 'fam_caixa_octogonal'] as const;

const LITERAIS = [
  { id: 'a', nome: 'Entrada esquerda', posicao: ['0', 'P / 2', 'A / 2'], direcao: ['-1', '0', '0'] },
  { id: 'b', nome: 'Entrada direita', posicao: ['L', 'P / 2', 'A / 2'], direcao: ['1', '0', '0'] },
  { id: 'c', nome: 'Entrada superior', posicao: ['L / 2', 'P / 2', 'A'], direcao: ['0', '0', '1'] },
  { id: 'd', nome: 'Entrada inferior', posicao: ['L / 2', 'P / 2', '0'], direcao: ['0', '0', '-1'] },
  { id: 'e', nome: 'Entrada de fundo', posicao: ['L / 2', 'P', 'A / 2'], direcao: ['0', '1', '0'] },
] as const;

describe('caixas de embutir: saídas em todas as faces', () => {
  for (const familiaId of CAIXAS) {
    it(`${familiaId}: cinco ligações, com a/b dos projetos antigos iguais e c/d/e nas faces novas`, () => {
      const f = familiaDaBiblioteca(familiaId);
      expect(f).toBeTruthy();
      const ligacoes = f!.ligacoes ?? [];
      expect(ligacoes).toHaveLength(5);
      expect(ligacoes.map((l) => l.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
      for (const literal of LITERAIS) {
        const l = ligacoes.find((x) => x.id === literal.id);
        expect(l).toBeTruthy();
        expect(l!.nome).toBe(literal.nome);
        expect(l!.dominio).toBe('eletroduto');
        expect(l!.posicao).toEqual(literal.posicao);
        expect(l!.direcao).toEqual(literal.direcao);
        expect(l!.diametro).toBe('De');
      }
    });

    it(`${familiaId}: a descrição cita as entradas de fundo`, () => {
      const f = familiaDaBiblioteca(familiaId);
      expect(f!.descricao).toContain('fundo');
    });
  }
});
