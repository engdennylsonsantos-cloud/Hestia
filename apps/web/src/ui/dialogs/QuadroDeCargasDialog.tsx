import { circuitosAgrupadosDoCircuito, dimensionarProjeto, listarOpcoesQuadroDeCargas, montarQuadroDeCargas } from '@hestia/engine';
import { tabelasDoProjeto, type Id } from '@hestia/model';
import { useMemo, useState, type ReactElement } from 'react';
import { editor, useProject } from '../../editor/controller.ts';
import { useT } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { escolherCampo, voltarASugestao, type CampoEscolha } from '../circuitos/dimensionamentoAcoes.ts';
import { DimensionamentoDetalhe } from '../circuitos/DimensionamentoDetalhe.tsx';
import { QuadroDeCargasView } from '../circuitos/quadroDeCargasView.tsx';
import { csvQuadroDeCargas } from '../circuitos/quadroDeCargasTexto.ts';
import { Aviso, Botao, Lista, Rodape } from '../kit/index.ts';
import { Dialog } from './Dialog.tsx';

/** Chave do seletor: o id do quadro, ou `sem-quadro` para o quadro virtual "Sem quadro". */
const CHAVE_SEM_QUADRO = 'sem-quadro';
const chaveDe = (id: Id | null): string => (id === null ? CHAVE_SEM_QUADRO : id);

/**
 * Diálogo "Quadro de cargas" (ficha F9): listagem por quadro de distribuição, uma linha por circuito, com totais e posições livres,
 * cópia e download do CSV. Desde a ficha M67 traz também a SUGESTÃO de condutor, disjuntor e queda de tensão por circuito, sob um aviso
 * fixo de conferência por responsável técnico, com a conta passo a passo, a escolha manual e o acesso às tabelas de cálculo.
 */
export function QuadroDeCargasDialog(): ReactElement {
  const { t } = useT();
  const project = useProject();
  const [escolha, setEscolha] = useState<string | null>(null);
  const [circuitoId, setCircuitoId] = useState<Id | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const close = (): void => useUi.setState({ dialog: null });

  const opcoes = useMemo(() => listarOpcoesQuadroDeCargas(project), [project]);
  const chaveAtiva = opcoes.some((o) => chaveDe(o.quadroId) === escolha) ? (escolha as string) : (opcoes[0] !== undefined ? chaveDe(opcoes[0].quadroId) : null);
  const quadroId: Id | null | undefined = chaveAtiva === null ? undefined : chaveAtiva === CHAVE_SEM_QUADRO ? null : chaveAtiva;
  const quadro = useMemo(() => (quadroId === undefined ? null : montarQuadroDeCargas(project, quadroId)), [project, quadroId]);
  const dimensionamento = useMemo(() => dimensionarProjeto(project), [project]);
  const tabelas = useMemo(() => tabelasDoProjeto(project), [project]);
  const linhaAtiva = quadro?.linhas.find((l) => l.circuitoId === circuitoId);
  const csv = (): string => (quadro === null ? '' : csvQuadroDeCargas(quadro, dimensionamento));

  const copiar = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(csv());
      setMensagem('CSV copiado.');
    } catch {
      setMensagem('Não foi possível copiar o CSV.');
    }
  };

  const baixar = (): void => {
    const nome = (project.name || 'projeto').replace(/[^\w-]+/g, '_');
    const quadroNome = (quadro?.nome ?? 'quadro').replace(/[^\w-]+/g, '_');
    const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `quadro-de-cargas-${nome}-${quadroNome}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const escolher = (campo: CampoEscolha, valor: number | null): void => {
    if (circuitoId !== null) escolherCampo(editor.store, circuitoId, campo, valor);
  };

  return (
    <Dialog
      id="quadro-de-cargas"
      title="Quadro de cargas"
      sub={t('m67_sub')}
      onClose={close}
      size="wide"
      footer={
        <Rodape
          esquerda={<span className="circ-msg" role="status">{mensagem ?? ''}</span>}
          extras={
            <>
              <Botao disabled={quadro === null} onClick={() => useUi.setState({ dialog: 'diagramaUnifilar', dialogArg: chaveAtiva ?? CHAVE_SEM_QUADRO })}>{t('m67_unifilar')}</Botao>
              <Botao onClick={() => useUi.setState({ dialog: 'tabelasDimensionamento', dialogArg: 'quadro' })}>{t('m67_tabelas')}</Botao>
              <Botao disabled={quadro === null} onClick={() => { void copiar(); }}>Copiar CSV</Botao>
              <Botao disabled={quadro === null} onClick={baixar}>Baixar CSV</Botao>
            </>
          }
          onFechar={close}
        />
      }
    >
      <Aviso nivel="aviso">{t('m67_aviso')}</Aviso>
      {opcoes.length === 0 || quadro === null ? (
        <p className="circ-vazio">Nenhum quadro nem circuito no projeto: crie um quadro e um circuito para listar as cargas.</p>
      ) : (
        <>
          <div className="circ-linha-quadro">
            <span>Quadro</span>
            <Lista
              ariaLabel="Quadro"
              value={chaveAtiva ?? ''}
              opcoes={opcoes.map((o) => ({ valor: chaveDe(o.quadroId), rotulo: o.nome }))}
              onChange={(v) => { setEscolha(v); setCircuitoId(null); setMensagem(null); }}
            />
          </div>
          <QuadroDeCargasView quadro={quadro} dimensionamento={dimensionamento} selecionado={circuitoId} onSelecionar={setCircuitoId} />
          {linhaAtiva !== undefined && dimensionamento[linhaAtiva.circuitoId] !== undefined ? (
            <DimensionamentoDetalhe
              nome={linhaAtiva.nome}
              entrada={{ tensaoV: linhaAtiva.tensao, potenciaVA: linhaAtiva.potenciaVA, agrupados: circuitosAgrupadosDoCircuito(project, linhaAtiva.circuitoId) }}
              dimensionamento={dimensionamento[linhaAtiva.circuitoId]!}
              escolha={project.dimensionamentoEletrico?.escolhas?.[linhaAtiva.circuitoId]}
              tabelas={tabelas}
              onEscolher={escolher}
              onVoltar={() => voltarASugestao(editor.store, linhaAtiva.circuitoId)}
            />
          ) : null}
        </>
      )}
    </Dialog>
  );
}
