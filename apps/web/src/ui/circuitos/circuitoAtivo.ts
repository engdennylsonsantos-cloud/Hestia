import type { Id, ProjectStore } from '@hestia/model';
import { create } from 'zustand';
import { editor } from '../../editor/controller.ts';
import { useI18n } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { pintarPonto, textoDaPintura, tentarAcao } from './circuitosAcoes.ts';

/*
 * Circuito ativo e modo "Pintar circuito" (ficha M52). Com a pintura ligada, cada ponto elétrico clicado na planta (ou no 3D)
 * entra no circuito ativo; clicar de novo no mesmo ponto o retira; Esc sai. O clique chega como seleção: a pintura lê a
 * seleção nova, grava e zera a seleção, então o mesmo ponto pode ser clicado outra vez. Nada é sugerido: só vale o que o usuário clica.
 */

interface EstadoCircuitoAtivo {
  /** Circuito escolhido na lista (destacado); a pintura grava nele. */
  ativo: Id | null;
  pintando: boolean;
}

export const useCircuitoAtivo = create<EstadoCircuitoAtivo>(() => ({ ativo: null, pintando: false }));

/** Classe do `body` com a pintura ligada: o CSS troca o cursor da planta. */
export const CLASSE_PINTANDO = 'pintando-circuito';

let cancelar: (() => void) | null = null;

/** Trata ids recém-selecionados: pinta cada um e devolve a mensagem de erro, se houve. */
export function pintarSelecionados(store: ProjectStore, circuitoId: Id, ids: readonly Id[]): string | null {
  if (ids.length === 0) return null;
  return tentarAcao(() => {
    store.transaction('m52_transacao_pintar', () => {
      for (const id of ids) pintarPonto(store, circuitoId, id);
    });
  });
}

/** Liga a pintura no circuito dado. Ligar de novo troca o circuito. */
export function iniciarPintura(circuitoId: Id, store: ProjectStore = editor.store): void {
  pararPintura();
  useCircuitoAtivo.setState({ ativo: circuitoId, pintando: true });
  if (store === editor.store && editor.activeTool.id !== 'select') editor.setTool('select');
  useUi.setState({ selection: [] });
  let anterior: readonly Id[] = [];
  const sair = useUi.subscribe((s) => {
    const novos = s.selection.filter((id) => !anterior.includes(id));
    anterior = s.selection;
    if (novos.length === 0) return;
    const erro = pintarSelecionados(store, circuitoId, novos);
    anterior = [];
    useUi.setState({ selection: [], status: erro ?? textoDaPintura(store.project, circuitoId, useI18n.getState().lang) });
  });
  const aoTeclar = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') pararPintura();
  };
  if (typeof window !== 'undefined') window.addEventListener('keydown', aoTeclar, true);
  if (typeof document !== 'undefined') document.body.classList.add(CLASSE_PINTANDO);
  cancelar = () => {
    sair();
    if (typeof window !== 'undefined') window.removeEventListener('keydown', aoTeclar, true);
    if (typeof document !== 'undefined') document.body.classList.remove(CLASSE_PINTANDO);
  };
  useUi.setState({ status: textoDaPintura(store.project, circuitoId, useI18n.getState().lang) });
}

/** Desliga a pintura (o circuito escolhido continua ativo). */
export function pararPintura(): void {
  if (!cancelar) return;
  cancelar();
  cancelar = null;
  useCircuitoAtivo.setState({ pintando: false });
  useUi.setState({ status: '' });
}
