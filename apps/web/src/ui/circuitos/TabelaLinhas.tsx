import type { ReactElement } from 'react';
import { useT } from '../../editor/i18n.ts';
import { Botao, CampoNumero } from '../kit/index.ts';

export interface ColunaTabela {
  /** Texto do cabeçalho (já traduzido). */
  titulo: string;
  casas: number;
}

export interface TabelaLinhasProps {
  /** Uma linha por item; cada linha tem um número por coluna, na ordem de `colunas`. */
  linhas: readonly (readonly number[])[];
  colunas: readonly ColunaTabela[];
  onEditar: (indice: number, coluna: number, valor: number) => void;
  onRemover: (indice: number) => void;
  onAdicionar: () => void;
  /** Identifica a tabela nos testes de navegador. */
  nome: string;
}

/** Tabela editável de linhas numéricas (ficha M67): um campo por célula, "Remover" por linha e "Adicionar linha" no fim. */
export function TabelaLinhas({ linhas, colunas, onEditar, onRemover, onAdicionar, nome }: TabelaLinhasProps): ReactElement {
  const { t } = useT();
  return (
    <div className="dim-tabela" data-tabela={nome}>
      <table className="circ-quant">
        <thead>
          <tr>
            {colunas.map((c) => <th key={c.titulo}>{c.titulo}</th>)}
            <th />
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha, i) => (
            <tr key={`${nome}-${i}`} data-linha={i}>
              {colunas.map((c, j) => (
                <td key={c.titulo}><CampoNumero value={linha[j] ?? 0} decimals={c.casas} onCommit={(v) => onEditar(i, j, v)} /></td>
              ))}
              <td><Botao variante="small" onClick={() => onRemover(i)}>{t('m67_remover')}</Botao></td>
            </tr>
          ))}
        </tbody>
      </table>
      <Botao variante="small" onClick={onAdicionar}>{t('m67_adicionar_linha')}</Botao>
    </div>
  );
}
