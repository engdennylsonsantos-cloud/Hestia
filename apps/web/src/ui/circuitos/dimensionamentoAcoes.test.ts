import { createEmptyProject, ProjectStore, type CircuitoEletrico, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { escolherCampo, proximaEscolha, voltarASugestao } from './dimensionamentoAcoes.ts';

/* Escolha manual de condutor e disjuntor (ficha M67): grava por comando, mantém a outra metade, limpa e desfaz num passo. */

const circuito: CircuitoEletrico = { id: 'c1', nome: 'C1', tipo: 'tomadas_uso_geral', tensao: 127, cor: '#d9480f', pontos: [] };
const loja = (): ProjectStore => {
  const s = new ProjectStore({ ...createEmptyProject('t'), circuitosEletricos: { c1: circuito } } as Project);
  return s;
};

describe('escolha manual do circuito', () => {
  it('proximaEscolha mantém a outra metade e limpa o campo com null', () => {
    expect(proximaEscolha(undefined, 'secaoMm2', 2.5)).toEqual({ secaoMm2: 2.5 });
    expect(proximaEscolha({ secaoMm2: 2.5 }, 'disjuntorA', 25)).toEqual({ secaoMm2: 2.5, disjuntorA: 25 });
    expect(proximaEscolha({ secaoMm2: 2.5, disjuntorA: 25 }, 'secaoMm2', null)).toEqual({ disjuntorA: 25 });
    expect(proximaEscolha({ secaoMm2: 2.5 }, 'secaoMm2', null)).toEqual({});
  });

  it('escolher grava, escolher o outro campo mantém o primeiro e cada ação é um passo', () => {
    const s = loja();
    escolherCampo(s, 'c1', 'secaoMm2', 2.5);
    escolherCampo(s, 'c1', 'disjuntorA', 25);
    expect(s.project.dimensionamentoEletrico?.escolhas?.c1).toEqual({ secaoMm2: 2.5, disjuntorA: 25 });
    s.undo();
    expect(s.project.dimensionamentoEletrico?.escolhas?.c1).toEqual({ secaoMm2: 2.5 });
  });

  it('esvaziar os dois campos limpa a escolha; voltar à sugestão também, e desfaz', () => {
    const s = loja();
    escolherCampo(s, 'c1', 'secaoMm2', 2.5);
    escolherCampo(s, 'c1', 'secaoMm2', null);
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
    escolherCampo(s, 'c1', 'disjuntorA', 20);
    voltarASugestao(s, 'c1');
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
    s.undo();
    expect(s.project.dimensionamentoEletrico?.escolhas?.c1).toEqual({ disjuntorA: 20 });
  });

  it('voltar à sugestão sem escolha não faz nada', () => {
    const s = loja();
    voltarASugestao(s, 'c1');
    s.undo();
    expect(s.project.circuitosEletricos?.c1).toBeDefined();
  });

  it('circuito inexistente é recusado pelo modelo', () => {
    expect(() => escolherCampo(loja(), 'nada', 'secaoMm2', 2.5)).toThrow();
  });
});
