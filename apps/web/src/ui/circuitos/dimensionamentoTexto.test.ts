import { dimensionarCircuito, type DimensionamentoDoCircuito } from '@hestia/engine';
import { createEmptyProject, tabelasDoProjeto } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { camposCsvDoDimensionamento, celulasDoDimensionamento, contaDoCircuito } from './dimensionamentoTexto.ts';

/* Texto do dimensionamento no quadro de cargas (ficha M67): células, marca de escolha manual e conta passo a passo (caso A da ficha M65). */

const T = tabelasDoProjeto(createEmptyProject('t'));
const entradaA = { tipo: 'iluminacao', tensaoV: 127, potenciaVA: 600, comprimentoM: 12, agrupados: 1 } as const;
const sugestao = dimensionarCircuito(entradaA, T);
const soSugestao: DimensionamentoDoCircuito = { circuitoId: 'c', sugestao, escolha: null, final: sugestao };

describe('células do quadro de cargas', () => {
  it('caso A: 4,7 A, seção 1,5, 6 A e queda 1,06 como sugestão (1 casa; queda com 2)', () => {
    const c = celulasDoDimensionamento(soSugestao);
    expect([c.ib, c.secao, c.disjuntor, c.queda]).toEqual(['4,7', '1,5', '6', '1,06']);
    expect(c.sugestao).toBe(true);
    expect(c.manual).toBe(false);
    expect(c.situacao).toBe('ok');
    expect(c.marcaAlerta).toBe(false);
  });

  it('escolha manual fica em negrito (manual) e a marca "!" só vem com aviso', () => {
    const limpa: DimensionamentoDoCircuito = { ...soSugestao, escolha: sugestao };
    expect(celulasDoDimensionamento(limpa).manual).toBe(true);
    expect(celulasDoDimensionamento(limpa).marcaAlerta).toBe(false);
    const comAviso = { ...sugestao, avisos: [...sugestao.avisos, 'Disjuntor acima da capacidade do condutor.'] };
    const c = celulasDoDimensionamento({ ...soSugestao, escolha: comAviso, final: comAviso });
    expect(c.marcaAlerta).toBe(true);
    expect(c.avisos).toEqual(['Disjuntor acima da capacidade do condutor.']);
  });

  it('sem comprimento: queda com traço e situação própria; sem dimensionamento tudo é traço', () => {
    const e = dimensionarCircuito({ ...entradaA, comprimentoM: null }, T);
    const c = celulasDoDimensionamento({ circuitoId: 'c', sugestao: e, escolha: null, final: e });
    expect(c.queda).toBe('-');
    expect(c.situacao).toBe('sem_comprimento');
    expect(c.avisos[0]).toMatch(/Sem comprimento/);
    expect(camposCsvDoDimensionamento(undefined)).toEqual(['-', '-', '-', '-', '-']);
  });

  it('campos do CSV: sugestão ou escolha manual na situação', () => {
    expect(camposCsvDoDimensionamento(soSugestao)).toEqual(['4,7', '1,5', '6', '1,06', 'ok; sugestão']);
    expect(camposCsvDoDimensionamento({ ...soSugestao, escolha: sugestao })[4]).toBe('ok; escolha manual');
  });
});

describe('conta passo a passo', () => {
  it('caso A lista Ib, agrupamento, seção mínima, seção com o motivo, Iz, disjuntor e queda com o limite', () => {
    const l = contaDoCircuito({ tensaoV: 127, potenciaVA: 600, agrupados: 1 }, soSugestao, T);
    expect(l.map((x) => x.chave)).toEqual(['m67_conta_ib', 'm67_conta_agrup', 'm67_conta_minima', 'm67_conta_secao', 'm67_conta_iz', 'm67_conta_disjuntor', 'm67_conta_queda']);
    expect(l[0]!.args).toEqual({ va: '600', v: '127', ib: '4,72' });
    expect(l[3]!.motivo).toBe('m67_motivo_minima_do_uso');
    expect(l[4]!.args).toMatchObject({ tab: '17,5', iz: '17,5' });
    expect(l[6]!.args).toEqual({ q: '1,06', lim: '4' });
  });

  it('escolha manual troca o motivo; sem seção na tabela a conta para na seção; dados inválidos não têm conta', () => {
    const manual = contaDoCircuito({ tensaoV: 127, potenciaVA: 600, agrupados: 1 }, { ...soSugestao, escolha: sugestao }, T);
    expect(manual[3]!.motivo).toBe('m67_motivo_escolha');
    const grande = dimensionarCircuito({ ...entradaA, tipo: 'tomadas_uso_geral', potenciaVA: 20000 }, T);
    const l = contaDoCircuito({ tensaoV: 127, potenciaVA: 20000, agrupados: 1 }, { circuitoId: 'c', sugestao: grande, escolha: null, final: grande }, T);
    expect(l.map((x) => x.chave)).toEqual(['m67_conta_ib', 'm67_conta_agrup', 'm67_conta_minima', 'm67_conta_sem_secao']);
    const ruim = dimensionarCircuito({ ...entradaA, tensaoV: 0 }, T);
    expect(contaDoCircuito({ tensaoV: 0, potenciaVA: 600, agrupados: 1 }, { circuitoId: 'c', sugestao: ruim, escolha: null, final: ruim }, T)).toEqual([]);
  });
});
