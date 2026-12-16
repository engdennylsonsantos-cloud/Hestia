import { NOTAS_PADRAO } from '@hestia/model';
import type { NotasLidas } from '@hestia/io';
import type { AlvoDeComandos } from '../circuitos/circuitosAcoes.ts';

/*
 * Aplicação de um arquivo de notas (ficha M72) ao projeto: parte pura, sem tela. Tudo numa transação (um Ctrl+Z desfaz o conjunto).
 * As notas carregadas NÃO marcam "conferido": a conferência é do projeto.
 */

export interface ResumoCarga {
  notas: number;
  tabelas: number;
}

/** "12 notas, 1 tabela": quanto o arquivo traz de utilizável. */
export const resumoDaCarga = (l: NotasLidas): ResumoCarga => ({ notas: Object.keys(l.notas).length, tabelas: Object.keys(l.tabelas ?? {}).length });

/** Aplica as notas e as tabelas lidas. Valor igual ao padrão apaga a nota do projeto. Devolve o que foi aplicado. */
export function aplicarNotasLidas(alvo: AlvoDeComandos, lido: NotasLidas): ResumoCarga {
  const resumo = resumoDaCarga(lido);
  if (resumo.notas === 0 && resumo.tabelas === 0) return resumo;
  alvo.transaction('Carregar notas padrão', () => {
    for (const [chave, valor] of Object.entries(lido.notas)) {
      const padrao = NOTAS_PADRAO.find((n) => n.chave === chave)?.valor;
      if (padrao !== undefined && Math.abs(valor - padrao) <= 1e-9) {
        if (alvo.project.notasProjeto?.[chave] !== undefined) alvo.exec({ type: 'resetNotaProjeto', chave });
      } else {
        alvo.exec({ type: 'setNotaProjeto', chave, valor });
      }
    }
    if (lido.tabelas !== undefined && resumo.tabelas > 0) {
      alvo.exec({ type: 'setTabelasDimensionamento', tabelas: { ...(alvo.project.dimensionamentoEletrico?.tabelas ?? {}), ...lido.tabelas } });
    }
  });
  return resumo;
}
