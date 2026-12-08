import { comandosDoQuadro, localizarParedeNoPonto, planejarQuadroNaParede } from '@hestia/engine';
import { familiaDaBiblioteca, ID_QUADRO_ELETRICO, type Id, type ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { iniciarInsercaoBloco, type ContextoConfirmacaoBloco } from '../viewport/inserirBloco.ts';

/*
 * Quadro de distribuição (M54): entra na parede pela MESMA inserção ao vivo do ponto elétrico (prévia com encaixe, R gira, Esc
 * cancela). Ao clicar, o motor planeja o quadro (centro na altura da nota `altura.quadroCentro`, nome QD1, QD2...) e tudo vai
 * numa transação. Número de posições: valor da instância `posicoes`, editado nas propriedades.
 */

/** Grava o quadro na parede sob o cursor. Devolve o id ou `null` (com o motivo na barra de estado). */
export function gravarQuadroEletrico(ctx: ContextoConfirmacaoBloco, posicoes?: number): Id | null {
  const achada = localizarParedeNoPonto(ctx.store.project, ctx.levelId, ctx.pontoNaParede ?? ctx.ponto);
  if (!achada) {
    useUi.setState({ status: 'Leve o cursor até uma parede reta para colocar o quadro.' });
    return null;
  }
  const plano = planejarQuadroNaParede(ctx.store.project, {
    paredeId: achada.paredeId,
    posicaoAoLongo: achada.posicaoAoLongo,
    nivelId: ctx.levelId,
    lado: achada.lado,
    ...(posicoes !== undefined ? { posicoes } : {}),
  });
  if (!plano.ok || plano.quadroId === undefined) {
    useUi.setState({ status: plano.motivo ?? 'Não foi possível colocar o quadro aqui.' });
    return null;
  }
  ctx.store.transaction('Quadro de distribuição', () => {
    for (const c of comandosDoQuadro(plano)) ctx.store.exec(c);
  });
  useUi.setState((s) => ({ selection: [plano.quadroId!], selectedLevel: null, status: `${plano.nome} colocado.`, previewTick: s.previewTick + 1 }));
  return plano.quadroId;
}

/** Entra na colocação ao vivo do quadro. `false` quando a família não existe. */
export function iniciarQuadroEletrico(store: ProjectStore = editor.store): boolean {
  if (!store.project.componentFamilies?.[ID_QUADRO_ELETRICO] && !familiaDaBiblioteca(ID_QUADRO_ELETRICO)) {
    useUi.setState({ status: 'A família do quadro não está na biblioteca.' });
    return false;
  }
  const ok = iniciarInsercaoBloco(ID_QUADRO_ELETRICO, 'clique', store, { aoConfirmar: (ctx) => gravarQuadroEletrico(ctx) });
  if (ok) useUi.setState({ status: 'Quadro: clique na parede · R gira · Esc cancela' });
  return ok;
}
