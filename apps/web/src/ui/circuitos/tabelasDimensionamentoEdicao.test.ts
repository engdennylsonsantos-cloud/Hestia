import { createEmptyProject, ProjectStore, tabelasDoProjeto, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import {
  adicionarLinha, campoAlterado, diferencasDoPadrao, editarCelula, editarSecaoMinima, editarValorUnico, errosDoRascunho, rascunhoDoProjeto, removerLinha, restaurarCampo, restaurarTudo, salvarTabelas, tabelasPadrao,
} from './tabelasDimensionamentoEdicao.ts';

/* Edição das tabelas de cálculo (ficha M67): linhas, restaurar, gravar só a diferença, erro de ordem e passo de desfazer. */

const loja = (): ProjectStore => new ProjectStore(createEmptyProject('t') as Project);

describe('edição das tabelas de dimensionamento', () => {
  it('o rascunho nasce igual ao padrão e é uma cópia', () => {
    const r = rascunhoDoProjeto(createEmptyProject('t'));
    expect(r).toEqual(tabelasPadrao());
    r.disjuntoresA.push(99);
    expect(tabelasPadrao().disjuntoresA).not.toContain(99);
  });

  it('adicionar linha acrescenta no fim, derivada da última', () => {
    const t = adicionarLinha(tabelasPadrao(), 'correntePorSecao');
    expect(t.correntePorSecao).toHaveLength(9);
    expect(t.correntePorSecao[8]).toEqual({ secaoMm2: 52.5, correnteA: 150 });
    expect(adicionarLinha(tabelasPadrao(), 'disjuntoresA').disjuntoresA.slice(-2)).toEqual([63, 73]);
    expect(adicionarLinha(tabelasPadrao(), 'fatorAgrupamento').fatorAgrupamento.slice(-1)).toEqual([{ circuitos: 10, fator: 0.5 }]);
  });

  it('remover linha tira a posição pedida e ignora índice fora da tabela', () => {
    const t = removerLinha(tabelasPadrao(), 'disjuntoresA', 0);
    expect(t.disjuntoresA[0]).toBe(10);
    expect(removerLinha(tabelasPadrao(), 'disjuntoresA', 99)).toEqual(tabelasPadrao());
  });

  it('editar célula, valor único e seção mínima não mexem no original', () => {
    const base = tabelasPadrao();
    const a = editarCelula(base, 'correntePorSecao', 1, 'correnteA', 26);
    expect(a.correntePorSecao[1]).toEqual({ secaoMm2: 2.5, correnteA: 26 });
    expect(base.correntePorSecao[1]!.correnteA).toBe(24);
    expect(editarCelula(base, 'disjuntoresA', 0, 'valor', 7).disjuntoresA[0]).toBe(7);
    expect(editarValorUnico(base, 'quedaMaximaPct', 5).quedaMaximaPct).toBe(5);
    expect(editarSecaoMinima(base, 'alarme', 2.5).secaoMinimaPorTipo.alarme).toBe(2.5);
    expect(editarValorUnico(base, 'quedaMaximaPct', Number.NaN)).toBe(base);
  });

  it('restaurar padrão por tabela e geral', () => {
    let t = editarValorUnico(tabelasPadrao(), 'quedaMaximaPct', 5);
    t = removerLinha(t, 'disjuntoresA', 0);
    expect(campoAlterado(t, 'quedaMaximaPct')).toBe(true);
    expect(campoAlterado(t, 'resistividade')).toBe(false);
    const r = restaurarCampo(t, 'quedaMaximaPct');
    expect(r.quedaMaximaPct).toBe(4);
    expect(r.disjuntoresA).toHaveLength(8);
    expect(restaurarTudo()).toEqual(tabelasPadrao());
  });

  it('só a diferença do padrão é gravada', () => {
    expect(diferencasDoPadrao(tabelasPadrao())).toEqual({});
    const t = editarValorUnico(removerLinha(tabelasPadrao(), 'disjuntoresA', 0), 'quedaMaximaPct', 5);
    expect(diferencasDoPadrao(t)).toEqual({ disjuntoresA: [10, 16, 20, 25, 32, 40, 50, 63], quedaMaximaPct: 5 });
  });

  it('erro de ordem: seções fora de ordem crescente barram o salvar', () => {
    const t = editarCelula(tabelasPadrao(), 'correntePorSecao', 0, 'secaoMm2', 100);
    expect(errosDoRascunho(t).length).toBeGreaterThan(0);
    const s = loja();
    expect(() => salvarTabelas(s, t)).toThrow();
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
  });

  it('salvar grava só a diferença, desfaz num passo e rascunho igual ao padrão limpa as tabelas', () => {
    const s = loja();
    salvarTabelas(s, editarValorUnico(tabelasPadrao(), 'quedaMaximaPct', 5));
    expect(s.project.dimensionamentoEletrico?.tabelas).toEqual({ quedaMaximaPct: 5 });
    expect(tabelasDoProjeto(s.project).quedaMaximaPct).toBe(5);
    salvarTabelas(s, rascunhoDoProjeto(s.project));
    expect(s.project.dimensionamentoEletrico?.tabelas).toEqual({ quedaMaximaPct: 5 });
    salvarTabelas(s, tabelasPadrao());
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
    s.undo();
    expect(s.project.dimensionamentoEletrico?.tabelas).toEqual({ quedaMaximaPct: 5 });
    s.undo();
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
  });

  it('salvar o padrão num projeto sem edição não cria passo de desfazer', () => {
    const s = loja();
    salvarTabelas(s, tabelasPadrao());
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
  });
});
