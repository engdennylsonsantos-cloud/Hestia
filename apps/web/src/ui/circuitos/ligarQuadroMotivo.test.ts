import { createEmptyProject, ProjectStore, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import type { PlanoLigacao } from '@hestia/engine';
import { linhasDoResumo } from './ligarQuadroAcoes.ts';

/*
 * P1-3(a) da auditoria MEP 029: quando a gravação recusa o traçado, a linha do circuito mostra o motivo real devolvido
 * pelo motor, com o rótulo no idioma da interface — não só o texto genérico "o traçado foi recusado".
 */

const MOTIVO = 'As conexões das duas pontas do tubo se sobrepõem: juntas ocupam 138,4 mm e o tubo tem só 35 mm entre os centros (faltam 103,4 mm).';

function loja(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t') as Project);
  s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'C1', nome: 'C1', tipo: 'tomadas_uso_geral', tensao: 127, cor: '#1c7ed6', pontos: [] } });
  return s;
}

const plano = (): PlanoLigacao => ({
  circuitoId: 'C1',
  quadroId: 'qd',
  rotas: [{
    circuitoId: 'C1',
    de: { componentId: 'cx1', ligacaoId: 'b', xyz: [0.75, 0.067, 0.3], direcao: [1, 0, 0] },
    para: { componentId: 'qd', ligacaoId: 'c', xyz: [0.5667, 0.032, 1.25], direcao: [0, 0, -1] },
    distanciaM: 1.2,
  }],
  jaLigados: [],
  semLigacao: [],
  dn: 20,
  cotaM: 2.75,
});

describe('P1-3(a): motivo do motor no resumo de ligar ao quadro', () => {
  it('a linha recusada traz o motivo real do motor e o rótulo no idioma ativo', () => {
    const s = loja();
    const pt = linhasDoResumo(s, [plano()], new Map([['C1', MOTIVO]]), 'pt');
    expect(pt[0]!.texto).toBe(`C1: sem caminho — ${MOTIVO}`);
    const en = linhasDoResumo(s, [plano()], new Map([['C1', MOTIVO]]), 'en');
    expect(en[0]!.texto).toBe(`C1: no path — ${MOTIVO}`);
    expect(en[0]!.texto).not.toContain('the route was refused');
  });

  it('motivo vazio cai no texto genérico traduzido e a linha sem recusa continua "ligado"', () => {
    const s = loja();
    const vazio = linhasDoResumo(s, [plano()], new Map([['C1', '']]), 'en');
    expect(vazio[0]!.texto).toBe('C1: no path (the route was refused)');
    const normal = linhasDoResumo(s, [plano()], new Map(), 'pt');
    expect(normal[0]!.texto).toBe('C1: 1,2 m ligado');
  });
});
