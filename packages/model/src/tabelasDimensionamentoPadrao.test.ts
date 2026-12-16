import { describe, expect, it } from 'vitest';
import type { TipoCircuito } from './circuitosEletricos.ts';
import type { TabelasDimensionamento } from './tabelasDimensionamento.ts';
import {
  ROTULOS_TABELAS,
  TABELAS_DIMENSIONAMENTO_PADRAO,
  tabelasDoProjeto,
  validarTabelas,
} from './tabelasDimensionamentoPadrao.ts';

/*
 * Ficha M66: dados padrão das tabelas do dimensionamento básico, mescla das edições do projeto e validação.
 * Os números são "valor típico de mercado (conferir)" e os testes usam valores literais.
 */

const base = (): TabelasDimensionamento => structuredClone<TabelasDimensionamento>(TABELAS_DIMENSIONAMENTO_PADRAO);

const alterar = (patch: Partial<TabelasDimensionamento>): TabelasDimensionamento => Object.assign(base(), patch);

describe('tabelas padrão', () => {
  it('traz as oito seções de corrente e 2,5 mm² vale 24 A', () => {
    expect(TABELAS_DIMENSIONAMENTO_PADRAO.correntePorSecao).toHaveLength(8);
    expect(TABELAS_DIMENSIONAMENTO_PADRAO.correntePorSecao.find((l) => l.secaoMm2 === 2.5)?.correnteA).toBe(24);
  });

  it('traz os nove fatores de agrupamento e os disjuntores em ordem', () => {
    expect(TABELAS_DIMENSIONAMENTO_PADRAO.fatorAgrupamento).toHaveLength(9);
    expect(TABELAS_DIMENSIONAMENTO_PADRAO.fatorAgrupamento[TABELAS_DIMENSIONAMENTO_PADRAO.fatorAgrupamento.length - 1]!.fator).toBe(0.5);
    expect(TABELAS_DIMENSIONAMENTO_PADRAO.disjuntoresA).toEqual([6, 10, 16, 20, 25, 32, 40, 50, 63]);
  });

  it('tem rótulo para cada tabela', () => {
    for (const chave of Object.keys(ROTULOS_TABELAS)) expect(ROTULOS_TABELAS[chave as keyof TabelasDimensionamento]).toBeTruthy();
  });
});

describe('tabelasDoProjeto', () => {
  it('sem o campo devolve os valores padrão num objeto novo', () => {
    const r = tabelasDoProjeto({});
    expect(r).toEqual(TABELAS_DIMENSIONAMENTO_PADRAO);
    expect(r).not.toBe(TABELAS_DIMENSIONAMENTO_PADRAO);
    expect(r.correntePorSecao).not.toBe(TABELAS_DIMENSIONAMENTO_PADRAO.correntePorSecao);
    expect(r.disjuntoresA).not.toBe(TABELAS_DIMENSIONAMENTO_PADRAO.disjuntoresA);
  });

  it('alterar o resultado não altera o padrão', () => {
    const r = tabelasDoProjeto({});
    r.correntePorSecao[0]!.correnteA = 999;
    r.disjuntoresA.push(100);
    expect(TABELAS_DIMENSIONAMENTO_PADRAO.correntePorSecao[0]!.correnteA).toBe(17.5);
    expect(TABELAS_DIMENSIONAMENTO_PADRAO.disjuntoresA).toHaveLength(9);
  });

  it('a edição de um campo substitui só aquele campo', () => {
    const r = tabelasDoProjeto({ dimensionamentoEletrico: { tabelas: { quedaMaximaPct: 5 } } });
    expect(r.quedaMaximaPct).toBe(5);
    expect(r.correntePorSecao).toEqual(TABELAS_DIMENSIONAMENTO_PADRAO.correntePorSecao);
    expect(r.disjuntoresA).toEqual(TABELAS_DIMENSIONAMENTO_PADRAO.disjuntoresA);
  });

  it('a lista de disjuntores editada substitui a inteira', () => {
    const r = tabelasDoProjeto({ dimensionamentoEletrico: { tabelas: { disjuntoresA: [10, 20] } } });
    expect(r.disjuntoresA).toEqual([10, 20]);
  });

  it('a tabela de seção mínima editada substitui a inteira', () => {
    const r = tabelasDoProjeto({ dimensionamentoEletrico: { tabelas: { secaoMinimaPorTipo: { ...base().secaoMinimaPorTipo, alarme: 2.5 } } } });
    expect(r.secaoMinimaPorTipo.alarme).toBe(2.5);
    expect(r.secaoMinimaPorTipo.iluminacao).toBe(1.5);
  });
});

describe('validarTabelas', () => {
  it('o padrão é válido', () => {
    expect(validarTabelas(TABELAS_DIMENSIONAMENTO_PADRAO)).toEqual([]);
  });

  it('acusa tabela de corrente vazia', () => {
    const erros = validarTabelas(alterar({ correntePorSecao: [] }));
    expect(erros.some((e) => e.includes('vazia'))).toBe(true);
  });

  it('acusa seção ou corrente menor ou igual a zero', () => {
    expect(validarTabelas(alterar({ correntePorSecao: [{ secaoMm2: 0, correnteA: 10 }] })).length).toBeGreaterThan(0);
    expect(validarTabelas(alterar({ correntePorSecao: [{ secaoMm2: 1.5, correnteA: 0 }] })).length).toBeGreaterThan(0);
  });

  it('acusa seções fora de ordem crescente', () => {
    const erros = validarTabelas(alterar({ correntePorSecao: [{ secaoMm2: 2.5, correnteA: 24 }, { secaoMm2: 1.5, correnteA: 17.5 }] }));
    expect(erros.some((e) => e.includes('seções'))).toBe(true);
  });

  it('acusa correntes fora de ordem crescente', () => {
    const erros = validarTabelas(alterar({ correntePorSecao: [{ secaoMm2: 1.5, correnteA: 30 }, { secaoMm2: 2.5, correnteA: 20 }] }));
    expect(erros.some((e) => e.includes('correntes'))).toBe(true);
  });

  it('acusa fator de agrupamento fora de (0, 1]', () => {
    const erros = validarTabelas(alterar({ fatorAgrupamento: [{ circuitos: 1, fator: 1.2 }] }));
    expect(erros.some((e) => e.includes('fator de agrupamento'))).toBe(true);
    expect(validarTabelas(alterar({ fatorAgrupamento: [{ circuitos: 1, fator: 0 }] })).length).toBeGreaterThan(0);
  });

  it('acusa fatores crescentes', () => {
    const erros = validarTabelas(alterar({ fatorAgrupamento: [{ circuitos: 1, fator: 0.5 }, { circuitos: 2, fator: 0.8 }] }));
    expect(erros.some((e) => e.includes('crescer'))).toBe(true);
  });

  it('acusa lista de disjuntores vazia, nula e fora de ordem', () => {
    expect(validarTabelas(alterar({ disjuntoresA: [] })).length).toBeGreaterThan(0);
    expect(validarTabelas(alterar({ disjuntoresA: [0, 10] })).length).toBeGreaterThan(0);
    const erros = validarTabelas(alterar({ disjuntoresA: [20, 10] }));
    expect(erros.some((e) => e.includes('ordem crescente'))).toBe(true);
  });

  it('acusa queda fora de (0, 20]', () => {
    expect(validarTabelas(alterar({ quedaMaximaPct: 0 })).some((e) => e.includes('queda'))).toBe(true);
    expect(validarTabelas(alterar({ quedaMaximaPct: 21 })).length).toBeGreaterThan(0);
  });

  it('acusa resistividade menor ou igual a zero', () => {
    expect(validarTabelas(alterar({ resistividade: 0 })).some((e) => e.includes('resistividade'))).toBe(true);
  });

  it('acusa fator de temperatura fora de (0, 1,5]', () => {
    expect(validarTabelas(alterar({ fatorTemperatura: 0 })).some((e) => e.includes('temperatura'))).toBe(true);
    expect(validarTabelas(alterar({ fatorTemperatura: 1.6 })).length).toBeGreaterThan(0);
  });

  it('acusa tipo de circuito sem seção mínima', () => {
    const semAlarme = base();
    delete (semAlarme.secaoMinimaPorTipo as Partial<Record<TipoCircuito, number>>).alarme;
    const erros = validarTabelas(semAlarme);
    expect(erros.some((e) => e.includes('Alarme'))).toBe(true);
  });
});
