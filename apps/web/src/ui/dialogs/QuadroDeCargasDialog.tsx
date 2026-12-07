import { listarOpcoesQuadroDeCargas, montarQuadroDeCargas } from '@hestia/engine';
import type { Id } from '@hestia/model';
import { useMemo, useState, type ReactElement } from 'react';
import { useProject } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { QuadroDeCargasView } from '../circuitos/quadroDeCargasView.tsx';
import { csvQuadroDeCargas } from '../circuitos/quadroDeCargasTexto.ts';
import { Botao, Lista, Rodape } from '../kit/index.ts';
import { Dialog } from './Dialog.tsx';

/** Chave do seletor: o id do quadro, ou `sem-quadro` para o quadro virtual "Sem quadro". */
const CHAVE_SEM_QUADRO = 'sem-quadro';
const chaveDe = (id: Id | null): string => (id === null ? CHAVE_SEM_QUADRO : id);

/**
 * Diálogo "Quadro de cargas" (ficha F9): listagem por quadro de distribuição, uma linha por circuito, com totais e posições livres,
 * cópia e download do CSV. Só LISTA o que foi informado: o programa não dimensiona. Texto fixo em português.
 */
export function QuadroDeCargasDialog(): ReactElement {
  const project = useProject();
  const [escolha, setEscolha] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const close = (): void => useUi.setState({ dialog: null });

  const opcoes = useMemo(() => listarOpcoesQuadroDeCargas(project), [project]);
  const chaveAtiva = opcoes.some((o) => chaveDe(o.quadroId) === escolha) ? (escolha as string) : (opcoes[0] !== undefined ? chaveDe(opcoes[0].quadroId) : null);
  const quadroId: Id | null | undefined = chaveAtiva === null ? undefined : chaveAtiva === CHAVE_SEM_QUADRO ? null : chaveAtiva;
  const quadro = useMemo(() => (quadroId === undefined ? null : montarQuadroDeCargas(project, quadroId)), [project, quadroId]);
  const csv = (): string => (quadro === null ? '' : csvQuadroDeCargas(quadro));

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

  return (
    <Dialog
      title="Quadro de cargas"
      sub="Listagem por quadro: um circuito por linha, com o que foi informado (pontos, potência em VA, comprimento pelo traçado). O programa só lista: não dimensiona."
      onClose={close}
      size="wide"
      footer={
        <Rodape
          esquerda={<span className="circ-msg" role="status">{mensagem ?? ''}</span>}
          extras={<><Botao disabled={quadro === null} onClick={() => { void copiar(); }}>Copiar CSV</Botao><Botao disabled={quadro === null} onClick={baixar}>Baixar CSV</Botao></>}
          onFechar={close}
        />
      }
    >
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
              onChange={(v) => { setEscolha(v); setMensagem(null); }}
            />
          </div>
          <QuadroDeCargasView quadro={quadro} />
        </>
      )}
    </Dialog>
  );
}
