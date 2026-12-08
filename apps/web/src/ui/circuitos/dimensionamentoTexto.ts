import { AVISO_DIMENSIONAMENTO, type DimensionamentoDoCircuito, type ResultadoDimensionamento, type SituacaoDimensionamento } from '@hestia/engine';
import type { TabelasDimensionamento } from '@hestia/model';
import { numeroMep } from '../orcamentoMep.ts';

/*
 * Parte pura da tela de dimensionamento (ficha M67): texto das células do quadro de cargas (corrente, condutor, disjuntor, queda e
 * situação) e a conta passo a passo de um circuito. O dimensionamento é SUGESTÃO: o primeiro aviso de todo resultado é o aviso
 * fixo de conferência por responsável técnico, e a escolha manual do usuário nunca é recusada, só marcada com "!".
 */

export { AVISO_DIMENSIONAMENTO };

const SEM_VALOR = '-';

/** Rótulos fixos em português das situações (CSV); a tela troca por chaves de tradução. */
export const ROTULO_SITUACAO: Readonly<Record<SituacaoDimensionamento, string>> = {
  ok: 'ok',
  sem_comprimento: 'sem comprimento',
  excede_tabela: 'carga acima da tabela',
  dados_invalidos: 'dados inválidos',
};

export interface CelulasDimensionamento {
  ib: string;
  secao: string;
  disjuntor: string;
  queda: string;
  situacao: SituacaoDimensionamento;
  /** Os números mostrados são só a sugestão (cinza claro, sufixo "sug."). */
  sugestao: boolean;
  /** Os números são a escolha manual do usuário (negrito). */
  manual: boolean;
  /** Avisos do resultado sem o aviso fixo: motivos de situação diferente de ok e alertas da escolha manual. */
  avisos: string[];
  /** A escolha manual tem aviso: a tela marca "!". */
  marcaAlerta: boolean;
}

const numeroOuTraco = (v: number | null, casas: number): string => (v === null ? SEM_VALOR : numeroMep(v, casas));

/** Células da linha de um circuito; circuito sem dimensionamento (não deveria ocorrer) fica com traços. */
export function celulasDoDimensionamento(d: DimensionamentoDoCircuito | undefined): CelulasDimensionamento {
  if (d === undefined) return { ib: SEM_VALOR, secao: SEM_VALOR, disjuntor: SEM_VALOR, queda: SEM_VALOR, situacao: 'dados_invalidos', sugestao: false, manual: false, avisos: [], marcaAlerta: false };
  const r = d.final;
  const manual = d.escolha !== null;
  const avisos = r.avisos.slice(1);
  return {
    ib: numeroOuTraco(r.correnteProjetoA, 1),
    secao: numeroOuTraco(r.secaoSugeridaMm2, 1),
    disjuntor: numeroOuTraco(r.disjuntorSugeridoA, 0),
    queda: numeroOuTraco(r.quedaPct, 2),
    situacao: r.situacao,
    sugestao: !manual,
    manual,
    avisos,
    marcaAlerta: manual && avisos.length > 0,
  };
}

/** Campos CSV das cinco colunas novas, na ordem do cabeçalho; a escolha manual vem marcada na situação. */
export function camposCsvDoDimensionamento(d: DimensionamentoDoCircuito | undefined): string[] {
  if (d === undefined) return [SEM_VALOR, SEM_VALOR, SEM_VALOR, SEM_VALOR, SEM_VALOR];
  const c = celulasDoDimensionamento(d);
  const base = ROTULO_SITUACAO[c.situacao];
  const situacao = c.manual ? `${base}; escolha manual${c.marcaAlerta ? ' (!)' : ''}` : `${base}; sugestão`;
  return [c.ib, c.secao, c.disjuntor, c.queda, situacao];
}

// units-ok: rótulo fixo da seção do condutor (mm²), grandeza elétrica que não é medida do projeto.
export const CABECALHO_DIMENSIONAMENTO: readonly string[] = ['Ib (A)', 'Condutor (mm²)', 'Disjuntor (A)', 'Queda (%)', 'Situação'];

// --- Conta passo a passo -----------------------------------------------------------------------------------------------------

export interface EntradaDaConta {
  tensaoV: number;
  potenciaVA: number;
  /** Circuitos no mesmo eletroduto (o que a rede elétrica contou). */
  agrupados: number;
}

type ChaveConta =
  | 'm67_conta_ib' | 'm67_conta_agrup' | 'm67_conta_minima' | 'm67_conta_secao' | 'm67_conta_sem_secao' | 'm67_conta_iz' | 'm67_conta_disjuntor' | 'm67_conta_queda' | 'm67_conta_sem_queda'
  | 'm67_motivo_minima_do_uso' | 'm67_motivo_corrente' | 'm67_motivo_queda' | 'm67_motivo_escolha';

export interface LinhaConta {
  chave: ChaveConta;
  args: Record<string, string | number>;
  /** Só na linha da seção: a chave do texto do motivo (a tela traduz e põe em `{motivo}`). */
  motivo?: ChaveConta;
}

const MOTIVO: Record<NonNullable<ResultadoDimensionamento['motivoDaSecao']>, ChaveConta> = {
  minima_do_uso: 'm67_motivo_minima_do_uso',
  corrente: 'm67_motivo_corrente',
  queda: 'm67_motivo_queda',
};

/**
 * Linhas da conta do resultado final do circuito, para o usuário conferir: Ib, agrupamento, seção mínima, seção e o motivo, Iz,
 * disjuntor e queda com o limite. Texto por chave de tradução; os números já vêm formatados (1 casa, queda com 2).
 */
export function contaDoCircuito(entrada: EntradaDaConta, d: DimensionamentoDoCircuito, tabelas: TabelasDimensionamento): LinhaConta[] {
  const r = d.final;
  const linhas: LinhaConta[] = [];
  if (r.correnteProjetoA === null) return linhas;
  linhas.push({ chave: 'm67_conta_ib', args: { va: numeroMep(entrada.potenciaVA, 0), v: numeroMep(entrada.tensaoV, 0), ib: numeroMep(r.correnteProjetoA, 2) } });
  linhas.push({ chave: 'm67_conta_agrup', args: { n: entrada.agrupados, f: numeroMep(r.fatorAgrupamento, 2) } });
  linhas.push({ chave: 'm67_conta_minima', args: { s: numeroMep(r.secaoMinimaMm2, 1) } });
  if (r.secaoSugeridaMm2 === null) {
    linhas.push({ chave: 'm67_conta_sem_secao', args: {} });
    return linhas;
  }
  const motivo = d.escolha !== null ? 'm67_motivo_escolha' : r.motivoDaSecao === null ? 'm67_motivo_minima_do_uso' : MOTIVO[r.motivoDaSecao];
  linhas.push({ chave: 'm67_conta_secao', args: { s: numeroMep(r.secaoSugeridaMm2, 1) }, motivo });
  const tab = tabelas.correntePorSecao.find((l) => l.secaoMm2 === r.secaoSugeridaMm2);
  if (tab !== undefined && r.correnteAdmissivelA !== null) {
    linhas.push({ chave: 'm67_conta_iz', args: { tab: numeroMep(tab.correnteA, 1), f: numeroMep(r.fatorAgrupamento, 2), temp: numeroMep(tabelas.fatorTemperatura, 2), iz: numeroMep(r.correnteAdmissivelA, 1) } });
  }
  if (r.disjuntorSugeridoA !== null) linhas.push({ chave: 'm67_conta_disjuntor', args: { in: numeroMep(r.disjuntorSugeridoA, 0) } });
  if (r.quedaPct === null) linhas.push({ chave: 'm67_conta_sem_queda', args: {} });
  else linhas.push({ chave: 'm67_conta_queda', args: { q: numeroMep(r.quedaPct, 2), lim: numeroMep(tabelas.quedaMaximaPct, 2) } });
  return linhas;
}
