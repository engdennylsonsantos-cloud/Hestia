import type { Lacuna, ResultadoAvaliacao } from './compare_lib.mjs';

export declare function gerarRelatorioHtml(
  resultados: readonly ResultadoAvaliacao[],
  lacunas: readonly Lacuna[],
  opcoes?: { titulo?: string },
): string;
