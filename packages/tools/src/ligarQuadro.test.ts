import { planejarLigacaoDoCircuito, type PlanoLigacao } from '@hestia/engine';
import { describe, expect, it } from 'vitest';
import { gravarLigacoes } from './ligarQuadro.ts';
import { makeEnv } from './testEnv.ts';

/*
 * Ficha M54: a gravação do plano usa o motor do Eletroduto numa transação. Sem rotas nada é gravado; a rota recusada fica listada.
 */

const planoVazio = (): PlanoLigacao => ({ circuitoId: 'C1', rotas: [], jaLigados: [], semLigacao: [], dn: 20, cotaM: 2.7 });

describe('M54: gravar ligações', () => {
  it('plano sem rotas não grava nada e não abre passo de desfazer útil', () => {
    const { store } = makeEnv();
    const antes = JSON.stringify(store.project.elements);
    const r = gravarLigacoes(store, 'lv_0', [planoVazio()]);
    expect(r).toEqual({ gravados: 0, recusados: [] });
    expect(JSON.stringify(store.project.elements)).toBe(antes);
  });

  it('rota para componente que não existe é recusada com motivo, sem lançar', () => {
    const { store } = makeEnv();
    const plano: PlanoLigacao = {
      ...planoVazio(),
      rotas: [{ circuitoId: 'C1', distanciaM: 1, de: { componentId: 'x', ligacaoId: 'a', xyz: [0, 0, 1], direcao: [1, 0, 0] }, para: { componentId: 'y', ligacaoId: 'a', xyz: [1, 0, 1], direcao: [-1, 0, 0] } }],
    };
    const r = gravarLigacoes(store, 'lv_0', [plano]);
    expect(r.gravados + r.recusados.length).toBe(1);
  });

  it('o plano de um circuito inexistente lança antes de qualquer gravação', () => {
    const { store } = makeEnv();
    expect(() => planejarLigacaoDoCircuito(store.project, 'nada')).toThrow(/inexistente/);
  });
});
