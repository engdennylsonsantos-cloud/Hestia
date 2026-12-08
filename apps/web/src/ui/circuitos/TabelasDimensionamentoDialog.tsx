import { ROTULO_TIPO_CIRCUITO, type TabelasDimensionamento } from '@hestia/model';
import { useState, type ReactElement, type ReactNode } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { useT, type Dict } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { Dialog } from '../dialogs/Dialog.tsx';
import { Aviso, Botao, CampoNumero, Rodape, Secao } from '../kit/index.ts';
import { TabelaLinhas, type ColunaTabela } from './TabelaLinhas.tsx';
import {
  adicionarLinha, campoAlterado, editarCelula, editarSecaoMinima, editarValorUnico, errosDoRascunho, rascunhoDoProjeto, removerLinha, restaurarCampo, restaurarTudo, salvarTabelas, TIPOS_DA_TABELA,
  type CampoTabela, type ColunaLinha, type TabelaDeLinhas, type ValorUnico,
} from './tabelasDimensionamentoEdicao.ts';

const TITULO: Record<CampoTabela, keyof Dict> = {
  correntePorSecao: 'm67_tab_corrente',
  fatorAgrupamento: 'm67_tab_agrupamento',
  secaoMinimaPorTipo: 'm67_tab_secao_minima',
  disjuntoresA: 'm67_tab_disjuntores',
  quedaMaximaPct: 'm67_tab_queda',
  resistividade: 'm67_tab_resistividade',
  fatorTemperatura: 'm67_tab_temperatura',
};

/** Casas decimais de cada valor único: a resistividade precisa de quatro; as outras duas. */
const CASAS_UNICO: Record<ValorUnico, number> = { quedaMaximaPct: 2, resistividade: 4, fatorTemperatura: 2 };

/**
 * Tabelas de cálculo do dimensionamento básico (ficha M67): as sete tabelas editáveis, todas "conferir". O rascunho só vai para o
 * projeto no Salvar, que é recusado enquanto houver erro; Cancelar e Salvar voltam ao quadro de cargas quando foi de lá que se abriu.
 */
export function TabelasDimensionamentoDialog(): ReactElement {
  const { t } = useT();
  const project = useProject();
  const origem = useUi((s) => s.dialogArg);
  const [rascunho, setRascunho] = useState<TabelasDimensionamento>(() => rascunhoDoProjeto(project));
  const erros = errosDoRascunho(rascunho);
  const fechar = (): void => useUi.setState({ dialog: origem === 'quadro' ? 'quadroDeCargas' : null, dialogArg: null });
  const salvar = (): void => {
    salvarTabelas(editor.store, rascunho);
    fechar();
  };

  const secao = (campo: CampoTabela, corpo: ReactNode): ReactElement => (
    <Secao
      titulo={`${t(TITULO[campo])} (${t('m67_conferir')})`}
      acoes={campoAlterado(rascunho, campo) ? <Botao variante="small" onClick={() => setRascunho(restaurarCampo(rascunho, campo))}>{t('m67_restaurar_tabela')}</Botao> : undefined}
    >
      {corpo}
    </Secao>
  );
  const linhas = (campo: TabelaDeLinhas, colunas: ColunaTabela[], chaves: ColunaLinha[], valores: readonly (readonly number[])[]): ReactElement => (
    <TabelaLinhas
      nome={campo}
      linhas={valores}
      colunas={colunas}
      onEditar={(i, j, v) => setRascunho(editarCelula(rascunho, campo, i, chaves[j]!, v))}
      onRemover={(i) => setRascunho(removerLinha(rascunho, campo, i))}
      onAdicionar={() => setRascunho(adicionarLinha(rascunho, campo))}
    />
  );
  const unico = (campo: ValorUnico): ReactElement => (
    <div data-valor-unico={campo}>
      <CampoNumero value={rascunho[campo]} decimals={CASAS_UNICO[campo]} min={0} onCommit={(v) => setRascunho(editarValorUnico(rascunho, campo, v))} />
    </div>
  );

  return (
    <Dialog
      id="tabelas-dimensionamento"
      title={t('m67_tabelas_titulo')}
      sub={t('m67_tabelas_sub')}
      size="M"
      onClose={fechar}
      footer={
        <Rodape
          esquerda={<Botao onClick={() => setRascunho(restaurarTudo())}>{t('m67_restaurar_tudo')}</Botao>}
          onCancelar={fechar}
          onOk={salvar}
          rotuloOk={t('m67_salvar')}
          okDesabilitado={erros.length > 0}
        />
      }
    >
      <Aviso nivel="aviso">{t('m67_aviso')}</Aviso>
      {erros.length > 0 ? <Aviso nivel="erro">{erros.map((e) => <div key={e}>{e}</div>)}</Aviso> : null}
      {secao('correntePorSecao', linhas('correntePorSecao', [{ titulo: t('m67_col_secao'), casas: 2 }, { titulo: t('m67_col_corrente'), casas: 2 }], ['secaoMm2', 'correnteA'], rascunho.correntePorSecao.map((l) => [l.secaoMm2, l.correnteA])))}
      {secao('fatorAgrupamento', linhas('fatorAgrupamento', [{ titulo: t('m67_col_circuitos'), casas: 0 }, { titulo: t('m67_col_fator'), casas: 2 }], ['circuitos', 'fator'], rascunho.fatorAgrupamento.map((l) => [l.circuitos, l.fator])))}
      {secao('secaoMinimaPorTipo', (
        <div className="dim-minimas" data-tabela="secaoMinimaPorTipo">
          {TIPOS_DA_TABELA.map((tipo) => (
            <label key={tipo} className="dim-escolha-campo">
              <span>{ROTULO_TIPO_CIRCUITO[tipo]}</span>
              <CampoNumero value={rascunho.secaoMinimaPorTipo[tipo]} decimals={2} min={0} onCommit={(v) => setRascunho(editarSecaoMinima(rascunho, tipo, v))} />
            </label>
          ))}
        </div>
      ))}
      {secao('disjuntoresA', linhas('disjuntoresA', [{ titulo: t('m67_col_disjuntor_a'), casas: 0 }], ['valor'], rascunho.disjuntoresA.map((v) => [v])))}
      {secao('quedaMaximaPct', unico('quedaMaximaPct'))}
      {secao('resistividade', unico('resistividade'))}
      {secao('fatorTemperatura', unico('fatorTemperatura'))}
    </Dialog>
  );
}
