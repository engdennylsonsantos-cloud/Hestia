import type { Project } from './types.ts';
import type { TabelasDimensionamento } from './tabelasDimensionamento.ts';
import { ROTULO_TIPO_CIRCUITO, TIPOS_CIRCUITO } from './circuitosEletricos.ts';

/*
 * Dados padrão das tabelas do dimensionamento básico dos circuitos (ficha M66, seção 8 das notas de projeto).
 * Só a ELÉTRICA tem dimensionamento e ele é uma SUGESTÃO editável de conferência por responsável técnico.
 * Todos os números são "valor típico de mercado (conferir)"; o usuário os edita na tela de tabelas (M67).
 */

/** Tabelas padrão do dimensionamento básico (ficha M66). Tratar sempre como somente leitura. */
export const TABELAS_DIMENSIONAMENTO_PADRAO: Readonly<TabelasDimensionamento> = {
  // CONFERIR: valor típico de mercado (conferir).
  correntePorSecao: [
    { secaoMm2: 1.5, correnteA: 17.5 },
    { secaoMm2: 2.5, correnteA: 24 },
    { secaoMm2: 4, correnteA: 32 },
    { secaoMm2: 6, correnteA: 41 },
    { secaoMm2: 10, correnteA: 57 },
    { secaoMm2: 16, correnteA: 76 },
    { secaoMm2: 25, correnteA: 101 },
    { secaoMm2: 35, correnteA: 125 },
  ],
  // CONFERIR: valor típico de mercado (conferir).
  fatorAgrupamento: [
    { circuitos: 1, fator: 1 },
    { circuitos: 2, fator: 0.8 },
    { circuitos: 3, fator: 0.7 },
    { circuitos: 4, fator: 0.65 },
    { circuitos: 5, fator: 0.6 },
    { circuitos: 6, fator: 0.57 },
    { circuitos: 7, fator: 0.54 },
    { circuitos: 8, fator: 0.52 },
    { circuitos: 9, fator: 0.5 },
  ],
  // CONFERIR: valor típico de mercado (conferir).
  secaoMinimaPorTipo: {
    iluminacao: 1.5,
    tomadas_uso_geral: 2.5,
    tomadas_uso_especifico: 2.5,
    alarme: 1.5,
    emergencia: 1.5,
  },
  // CONFERIR: valor típico de mercado (conferir).
  disjuntoresA: [6, 10, 16, 20, 25, 32, 40, 50, 63],
  // CONFERIR: valor típico de mercado (conferir).
  quedaMaximaPct: 4,
  // CONFERIR: valor típico de mercado (conferir).
  resistividade: 0.0178,
  // CONFERIR: valor típico de mercado (conferir).
  fatorTemperatura: 1,
};

/** Rótulos (português) de cada tabela; a tela troca por chaves de tradução (ficha M67). */
export const ROTULOS_TABELAS: Readonly<Record<keyof TabelasDimensionamento, string>> = {
  correntePorSecao: 'Corrente máxima por seção',
  fatorAgrupamento: 'Fator de agrupamento',
  secaoMinimaPorTipo: 'Seção mínima por uso',
  disjuntoresA: 'Disjuntores comerciais',
  quedaMaximaPct: 'Queda de tensão máxima (%)',
  resistividade: 'Resistividade do cobre (ohm·mm²/m)', // units-ok: rótulo da unidade da resistividade, não é formatação de valor
  fatorTemperatura: 'Fator de temperatura',
};

/**
 * Tabelas efetivas do projeto: o padrão com cada campo editado em `p.dimensionamentoEletrico.tabelas`
 * SUBSTITUINDO o campo inteiro (sem mesclar linhas). Sempre devolve um objeto novo, nunca o padrão.
 */
export function tabelasDoProjeto(p: Pick<Project, 'dimensionamentoEletrico'>): TabelasDimensionamento {
  const tabelas = structuredClone<TabelasDimensionamento>(TABELAS_DIMENSIONAMENTO_PADRAO);
  const edicoes = p.dimensionamentoEletrico?.tabelas;
  if (!edicoes) return tabelas;
  if (edicoes.correntePorSecao !== undefined) tabelas.correntePorSecao = structuredClone(edicoes.correntePorSecao);
  if (edicoes.fatorAgrupamento !== undefined) tabelas.fatorAgrupamento = structuredClone(edicoes.fatorAgrupamento);
  if (edicoes.secaoMinimaPorTipo !== undefined) tabelas.secaoMinimaPorTipo = structuredClone(edicoes.secaoMinimaPorTipo);
  if (edicoes.disjuntoresA !== undefined) tabelas.disjuntoresA = structuredClone(edicoes.disjuntoresA);
  if (edicoes.quedaMaximaPct !== undefined) tabelas.quedaMaximaPct = edicoes.quedaMaximaPct;
  if (edicoes.resistividade !== undefined) tabelas.resistividade = edicoes.resistividade;
  if (edicoes.fatorTemperatura !== undefined) tabelas.fatorTemperatura = edicoes.fatorTemperatura;
  return tabelas;
}

/**
 * Confere as tabelas e devolve a lista de problemas em português (vazia = ok). Função pura: não altera e não lança.
 * A tela de tabelas (M67) mostra as mensagens e recusa gravar uma tabela inválida.
 */
export function validarTabelas(t: TabelasDimensionamento): string[] {
  const erros: string[] = [];

  if (t.correntePorSecao.length === 0) erros.push('A tabela de corrente por seção está vazia.');
  for (const linha of t.correntePorSecao) {
    if (!Number.isFinite(linha.secaoMm2) || linha.secaoMm2 <= 0) erros.push('A seção precisa ser maior que zero.');
    if (!Number.isFinite(linha.correnteA) || linha.correnteA <= 0) erros.push('A corrente precisa ser maior que zero.');
  }
  for (let i = 1; i < t.correntePorSecao.length; i++) {
    if (t.correntePorSecao[i]!.secaoMm2 <= t.correntePorSecao[i - 1]!.secaoMm2) {
      erros.push('As seções precisam estar em ordem crescente.');
      break;
    }
  }
  for (let i = 1; i < t.correntePorSecao.length; i++) {
    if (t.correntePorSecao[i]!.correnteA <= t.correntePorSecao[i - 1]!.correnteA) {
      erros.push('As correntes precisam estar em ordem crescente.');
      break;
    }
  }

  if (t.fatorAgrupamento.length === 0) erros.push('A tabela de fator de agrupamento está vazia.');
  for (const linha of t.fatorAgrupamento) {
    if (!Number.isFinite(linha.fator) || linha.fator <= 0 || linha.fator > 1) {
      erros.push('O fator de agrupamento precisa estar entre 0 (exclusivo) e 1.');
      break;
    }
  }
  for (let i = 1; i < t.fatorAgrupamento.length; i++) {
    if (t.fatorAgrupamento[i]!.fator > t.fatorAgrupamento[i - 1]!.fator) {
      erros.push('Os fatores de agrupamento não podem crescer com o número de circuitos.');
      break;
    }
  }

  if (t.disjuntoresA.length === 0) erros.push('A lista de disjuntores comerciais está vazia.');
  for (const a of t.disjuntoresA) {
    if (!Number.isFinite(a) || a <= 0) {
      erros.push('O disjuntor precisa ser maior que zero.');
      break;
    }
  }
  for (let i = 1; i < t.disjuntoresA.length; i++) {
    if (t.disjuntoresA[i]! <= t.disjuntoresA[i - 1]!) {
      erros.push('Os disjuntores comerciais precisam estar em ordem crescente.');
      break;
    }
  }

  if (!Number.isFinite(t.quedaMaximaPct) || t.quedaMaximaPct <= 0 || t.quedaMaximaPct > 20) {
    erros.push('A queda de tensão máxima precisa estar entre 0 (exclusivo) e 20%.');
  }
  if (!Number.isFinite(t.resistividade) || t.resistividade <= 0) {
    erros.push('A resistividade do cobre precisa ser maior que zero.');
  }
  if (!Number.isFinite(t.fatorTemperatura) || t.fatorTemperatura <= 0 || t.fatorTemperatura > 1.5) {
    erros.push('O fator de temperatura precisa estar entre 0 (exclusivo) e 1,5.');
  }

  for (const tipo of TIPOS_CIRCUITO) {
    const secao = t.secaoMinimaPorTipo[tipo];
    if (!Number.isFinite(secao) || secao <= 0) {
      erros.push(`O tipo de circuito "${ROTULO_TIPO_CIRCUITO[tipo]}" está sem seção mínima.`);
    }
  }

  return erros;
}
