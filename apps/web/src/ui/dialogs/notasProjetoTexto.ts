import { GRUPOS_NOTAS, NOTAS_PADRAO, notaConferida, notaDe, type NotaPadrao, type Project } from '@hestia/model';

/*
 * Parte pura do diálogo "Notas de projeto" (ficha M73): relatório em texto e CSV da conferência. Mesmo padrão do texto do
 * quadro de cargas: função pura, textos fixos em português, a unidade da nota vem da tabela. LISTAGEM do que está no
 * projeto e no padrão; nenhuma sugestão de ponto ou de dimensionamento é feita nem mostrada aqui.
 */

export const TITULO_NOTAS_PROJETO =
  'Notas de projeto (valores típicos de mercado, conferir com o responsável técnico)';

export const CABECALHO_NOTAS_PROJETO =
  'grupo;chave;descricao;valor;unidade;padrao;alterado;conferidoPor;conferidoEm';

/** Valor com a unidade da nota ("350 mm", "2 %"); sem unidade, só o número. */
function valorComUnidade(valor: number, unidade: NotaPadrao['unidade']): string {
  return unidade === '' ? String(valor) : `${valor} ${unidade}`;
}

/** Selo de conferência no fim da linha, quando a nota tem nome e/ou data. */
function seloDaNota(p: Project, chave: string): string {
  const selo = notaConferida(p, chave);
  if (selo === undefined) return '';
  if (selo.conferidoPor !== undefined && selo.conferidoEm !== undefined) {
    return ` - conferido por ${selo.conferidoPor} em ${selo.conferidoEm}`;
  }
  if (selo.conferidoPor !== undefined) return ` - conferido por ${selo.conferidoPor}`;
  if (selo.conferidoEm !== undefined) return ` - conferido em ${selo.conferidoEm}`;
  return '';
}

/** Uma linha de nota: rótulo, valor efetivo, marca de padrão/alterado e selo de conferência. */
function linhaDaNota(p: Project, nota: NotaPadrao): string {
  const valor = notaDe(p, nota.chave);
  const situacao = valor === nota.valor ? '[padrão]' : `[alterado; padrão ${nota.valor}]`;
  return `${nota.rotulo}: ${valorComUnidade(valor, nota.unidade)} ${situacao}${seloDaNota(p, nota.chave)}`;
}

/**
 * Relatório de conferência das notas de projeto: uma linha de título, uma linha por grupo e, abaixo, uma linha por nota.
 * Texto simples, `\n` entre as linhas, sem tabulação.
 */
export function notasProjetoTexto(p: Project): string {
  const linhas: string[] = [TITULO_NOTAS_PROJETO];
  for (const grupo of GRUPOS_NOTAS) {
    linhas.push(grupo);
    for (const nota of NOTAS_PADRAO) {
      if (nota.grupo === grupo) linhas.push(linhaDaNota(p, nota));
    }
  }
  return linhas.join('\n');
}

/** Campo CSV: entre aspas duplas quando contém `;`, `"` ou quebra de linha (aspas duplicadas dentro). */
function campoCsv(valor: string): string {
  if (!/[;"\n\r]/.test(valor)) return valor;
  return `"${valor.replace(/"/g, '""')}"`;
}

/** CSV das notas: cabeçalho, uma linha por nota, decimal com ponto e `sim`/`nao` na coluna `alterado`. */
export function notasProjetoCsv(p: Project): string {
  const corpo = NOTAS_PADRAO.map((nota) => {
    const valor = notaDe(p, nota.chave);
    const selo = notaConferida(p, nota.chave);
    const campos = [
      nota.grupo,
      nota.chave,
      nota.rotulo,
      String(valor),
      nota.unidade,
      String(nota.valor),
      valor === nota.valor ? 'nao' : 'sim',
      selo?.conferidoPor ?? '',
      selo?.conferidoEm ?? '',
    ];
    return campos.map(campoCsv).join(';');
  });
  return [CABECALHO_NOTAS_PROJETO, ...corpo].join('\n');
}
