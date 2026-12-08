import type { DimensionamentoDoCircuito } from '@hestia/engine';
import type { EscolhaCircuito as EscolhaDoCircuitoModelo, TabelasDimensionamento } from '@hestia/model';
import type { ReactElement } from 'react';
import { useT } from '../../editor/i18n.ts';
import { Secao } from '../kit/index.ts';
import type { CampoEscolha } from './dimensionamentoAcoes.ts';
import { contaDoCircuito, type EntradaDaConta } from './dimensionamentoTexto.ts';
import { EscolhaCircuito } from './escolhaCircuito.tsx';

export interface DimensionamentoDetalheProps {
  nome: string;
  entrada: EntradaDaConta;
  dimensionamento: DimensionamentoDoCircuito;
  escolha: EscolhaDoCircuitoModelo | undefined;
  tabelas: TabelasDimensionamento;
  onEscolher: (campo: CampoEscolha, valor: number | null) => void;
  onVoltar: () => void;
}

/** Detalhe do circuito escolhido no quadro de cargas (ficha M67): a conta passo a passo para conferir e a escolha manual de condutor e disjuntor. */
export function DimensionamentoDetalhe({ nome, entrada, dimensionamento, escolha, tabelas, onEscolher, onVoltar }: DimensionamentoDetalheProps): ReactElement {
  const { t } = useT();
  const linhas = contaDoCircuito(entrada, dimensionamento, tabelas);
  return (
    <Secao titulo={t('m67_detalhe_titulo', { nome })}>
      <ol className="dim-conta" data-conta-circuito={dimensionamento.circuitoId}>
        {linhas.map((l) => (
          <li key={l.chave}>{t(l.chave, l.motivo === undefined ? l.args : { ...l.args, motivo: t(l.motivo) })}</li>
        ))}
      </ol>
      <EscolhaCircuito escolha={escolha} dimensionamento={dimensionamento} tabelas={tabelas} onEscolher={onEscolher} onVoltar={onVoltar} />
    </Secao>
  );
}
