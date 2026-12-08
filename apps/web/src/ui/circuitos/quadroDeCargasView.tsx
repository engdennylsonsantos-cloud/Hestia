import type { DimensionamentoDoCircuito, QuadroDeCargas } from '@hestia/engine';
import type { Id } from '@hestia/model';
import type { ReactElement } from 'react';
import { useT } from '../../editor/i18n.ts';
import type { Dict } from '../../editor/i18n.ts';
import { celulasDoDimensionamento, type CelulasDimensionamento } from './dimensionamentoTexto.ts';
import {
  CABECALHO_QUADRO_DE_CARGAS,
  descricaoDoCircuito,
  resumoDoQuadroDeCargas,
  textoAlertas,
  textoComprimentoDoCircuito,
} from './quadroDeCargasTexto.ts';
import { numeroMep } from '../orcamentoMep.ts';
import './circuitos.css';

/*
 * Tabela do diálogo "Quadro de cargas" (ficha F9): só apresentação. Uma linha por circuito do quadro escolhido, com o rodapé de
 * totais e posições. Mesmas linhas que o CSV. As colunas Ib, Condutor, Disjuntor, Queda e Situação (ficha M67) são SUGESTÃO do
 * cálculo básico: cinza claro com "sug." enquanto for só sugestão, negrito quando for escolha manual, amarelo quando a situação não é ok.
 */

const COLUNAS_DIM: readonly (keyof Dict)[] = ['m67_col_ib', 'm67_col_condutor', 'm67_col_disjuntor', 'm67_col_queda', 'm67_col_situacao'];
const SITUACAO: Record<CelulasDimensionamento['situacao'], keyof Dict> = {
  ok: 'm67_sit_ok',
  sem_comprimento: 'm67_sit_sem_comprimento',
  excede_tabela: 'm67_sit_excede',
  dados_invalidos: 'm67_sit_invalido',
};

export interface QuadroDeCargasViewProps {
  quadro: QuadroDeCargas;
  /** `dimensionarProjeto(p)`; sem ele as colunas do cálculo ficam com traço. */
  dimensionamento?: Readonly<Record<Id, DimensionamentoDoCircuito>>;
  selecionado?: Id | null;
  onSelecionar?: (circuitoId: Id) => void;
}

/** Célula de valor do cálculo: cinza com "sug." quando é só sugestão, negrito quando é escolha manual, "!" quando a escolha tem aviso. */
function CelulaDim({ texto, c, comSufixo }: { texto: string; c: CelulasDimensionamento; comSufixo: boolean }): ReactElement {
  const { t } = useT();
  const classe = c.manual ? 'dim-manual' : c.sugestao ? 'dim-sug' : undefined;
  return (
    <td className={`${classe ?? ''}${c.situacao !== 'ok' ? ' dim-amarela' : ''}`.trim() || undefined} title={c.avisos[0]}>
      {texto}
      {comSufixo && c.sugestao && texto !== '-' ? <span className="dim-sufixo"> {t('m67_sug')}</span> : null}
      {c.marcaAlerta ? <span className="dim-marca" aria-label={t('m67_alerta')}> !</span> : null}
    </td>
  );
}

export function QuadroDeCargasView({ quadro, dimensionamento = {}, selecionado = null, onSelecionar }: QuadroDeCargasViewProps): ReactElement {
  const { t } = useT();
  const cabecalho = [...CABECALHO_QUADRO_DE_CARGAS.slice(0, 9), ...COLUNAS_DIM.map((k) => t(k)), ...CABECALHO_QUADRO_DE_CARGAS.slice(14)];
  return (
    <div data-quadro-de-cargas={quadro.quadroId ?? 'sem-quadro'}>
      {quadro.linhas.length === 0 ? (
        <p className="circ-vazio">Nenhum circuito neste quadro.</p>
      ) : (
        <div className="circ-quant-wrap">
          <table className="circ-quant">
            <thead>
              <tr>
                {cabecalho.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quadro.linhas.map((l) => {
                const c = celulasDoDimensionamento(dimensionamento[l.circuitoId]);
                return (
                  <tr
                    key={l.circuitoId}
                    data-circuito={l.nome}
                    className={selecionado === l.circuitoId ? 'dim-linha-sel' : onSelecionar ? 'dim-linha' : undefined}
                    aria-selected={selecionado === l.circuitoId}
                    tabIndex={onSelecionar ? 0 : undefined}
                    onClick={onSelecionar ? () => onSelecionar(l.circuitoId) : undefined}
                    onKeyDown={onSelecionar ? (e) => { if (e.key === 'Enter') onSelecionar(l.circuitoId); } : undefined}
                  >
                    <td>{l.nome}</td>
                    <td>{descricaoDoCircuito(l)}</td>
                    <td>{l.tensao}</td>
                    <td>{l.pontos.tomadas}</td>
                    <td>{l.pontos.interruptores}</td>
                    <td>{l.pontos.luminarias}</td>
                    <td>{l.pontos.outros}</td>
                    <td>{`${numeroMep(l.potenciaVA, 0)} VA`}</td>
                    <td>{textoComprimentoDoCircuito(l)}</td>
                    <CelulaDim texto={c.ib} c={c} comSufixo={false} />
                    <CelulaDim texto={c.secao} c={c} comSufixo />
                    <CelulaDim texto={c.disjuntor} c={c} comSufixo />
                    <CelulaDim texto={c.queda} c={c} comSufixo={false} />
                    <td className={c.situacao !== 'ok' ? 'dim-amarela' : undefined} title={c.avisos[0]}>{t(SITUACAO[c.situacao])}</td>
                    <td>
                      <span className="circ-cor" style={{ display: 'inline-block', width: 12, height: 12, background: l.cor, borderRadius: 2, marginRight: 6, verticalAlign: 'middle' }} aria-hidden="true" />
                      {l.cor}
                    </td>
                    <td>{textoAlertas(l)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <dl className="circ-resumo" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 20px', marginTop: 12 }}>
        {resumoDoQuadroDeCargas(quadro).map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dt style={{ display: 'inline', opacity: 0.7 }}>{rotulo}: </dt>
            <dd style={{ display: 'inline', margin: 0, fontWeight: 600 }}>{valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
