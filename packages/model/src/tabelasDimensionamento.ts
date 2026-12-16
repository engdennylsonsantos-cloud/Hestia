import type { TipoCircuito } from './circuitosEletricos.ts';

/*
 * Forma das tabelas do dimensionamento básico dos circuitos elétricos (ficha M00). Só o TIPO: os valores padrão ("conferir")
 * ficam em `tabelasDimensionamentoPadrao.ts` (ficha M66) e a cópia editada pelo usuário em `Project.dimensionamentoEletrico`.
 */
export interface TabelasDimensionamento {
  /** Ordem crescente de seção. */
  correntePorSecao: { secaoMm2: number; correnteA: number }[];
  /** Ordem crescente de `circuitos`; a última linha vale para esse número ou mais. */
  fatorAgrupamento: { circuitos: number; fator: number }[];
  secaoMinimaPorTipo: Record<TipoCircuito, number>;
  /** Ordem crescente (A). */
  disjuntoresA: number[];
  quedaMaximaPct: number;
  resistividade: number;
  fatorTemperatura: number;
}
