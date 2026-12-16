import type { DimensionamentoDoCircuito } from '@hestia/engine';
import type { EscolhaCircuito, TabelasDimensionamento } from '@hestia/model';
import type { ReactElement } from 'react';
import { useT } from '../../editor/i18n.ts';
import { Botao, Lista, type OpcaoSeletor } from '../kit/index.ts';
import { numeroMep } from '../orcamentoMep.ts';
import type { CampoEscolha } from './dimensionamentoAcoes.ts';

export interface EscolhaCircuitoProps {
  escolha: EscolhaCircuito | undefined;
  dimensionamento: DimensionamentoDoCircuito;
  tabelas: TabelasDimensionamento;
  onEscolher: (campo: CampoEscolha, valor: number | null) => void;
  onVoltar: () => void;
}

/** Opções de uma lista de escolha: a primeira ("sugestão") deixa o campo no que o cálculo sugere. */
export function opcoesDeEscolha(valores: readonly number[], rotuloSugestao: string, casas: number): OpcaoSeletor[] {
  return [{ valor: '', rotulo: rotuloSugestao }, ...valores.map((v) => ({ valor: String(v), rotulo: numeroMep(v, casas) }))];
}

/**
 * Escolha manual do circuito (ficha M67): seção do condutor e disjuntor por lista (valores das tabelas), com "Voltar à sugestão".
 * Escolha com aviso é aceita; a marca "!" e o texto do aviso aparecem logo abaixo.
 */
export function EscolhaCircuito({ escolha, dimensionamento, tabelas, onEscolher, onVoltar }: EscolhaCircuitoProps): ReactElement {
  const { t } = useT();
  const secoes = opcoesDeEscolha(tabelas.correntePorSecao.map((l) => l.secaoMm2), t('m67_escolha_sugestao'), 1);
  const disjuntores = opcoesDeEscolha(tabelas.disjuntoresA, t('m67_escolha_sugestao'), 0);
  const alertas = dimensionamento.escolha === null ? [] : dimensionamento.final.avisos.slice(1);
  const lido = (v: string): number | null => (v === '' ? null : Number(v));
  return (
    <div className="dim-escolha" data-escolha-circuito={dimensionamento.circuitoId}>
      <label className="dim-escolha-campo">
        <span>{t('m67_escolha_secao')}</span>
        <Lista ariaLabel={t('m67_escolha_secao')} value={escolha?.secaoMm2 === undefined ? '' : String(escolha.secaoMm2)} opcoes={secoes} onChange={(v) => onEscolher('secaoMm2', lido(v))} />
      </label>
      <label className="dim-escolha-campo">
        <span>{t('m67_escolha_disjuntor')}</span>
        <Lista ariaLabel={t('m67_escolha_disjuntor')} value={escolha?.disjuntorA === undefined ? '' : String(escolha.disjuntorA)} opcoes={disjuntores} onChange={(v) => onEscolher('disjuntorA', lido(v))} />
      </label>
      <Botao disabled={escolha === undefined} onClick={onVoltar}>{t('m67_voltar_sugestao')}</Botao>
      {alertas.length > 0 ? (
        <ul className="dim-alertas" role="status">
          {alertas.map((a) => <li key={a}><span className="dim-marca" aria-hidden="true">!</span> {a}</li>)}
        </ul>
      ) : null}
    </div>
  );
}
