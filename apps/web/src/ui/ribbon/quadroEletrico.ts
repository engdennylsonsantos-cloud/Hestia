import { comandosDoQuadro, localizarParedeNoPonto, planejarQuadroNaParede } from '@hestia/engine';
import { familiaDaBiblioteca, ID_QUADRO_ELETRICO, type Id, type ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { t as traduzir, useI18n } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { iniciarInsercaoBloco, type ContextoConfirmacaoBloco } from '../viewport/inserirBloco.ts';

/*
 * Quadro de distribuição (M54): entra na parede pela MESMA inserção ao vivo do ponto elétrico (prévia com encaixe, R gira, Esc
 * cancela). Ao clicar, o motor planeja o quadro (centro na altura da nota `altura.quadroCentro`, nome QD1, QD2...) e tudo vai
 * numa transação. Número de posições: valor da instância `posicoes`, editado nas propriedades.
 */

/** Grava o quadro na parede sob o cursor. Devolve o id ou `null` (com o motivo na barra de estado). */
export function gravarQuadroEletrico(ctx: ContextoConfirmacaoBloco, posicoes?: number): Id | null {
  const lang = useI18n.getState().lang;
  const achada = localizarParedeNoPonto(ctx.store.project, ctx.levelId, ctx.pontoNaParede ?? ctx.ponto);
  if (!achada) {
    useUi.setState({ status: traduzir(lang, 'm54_status_sem_parede') });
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
    useUi.setState({ status: plano.motivo ?? traduzir(lang, 'm54_status_nao_colocou') });
    return null;
  }
  ctx.store.transaction(traduzir(lang, 'm54_transacao'), () => {
    for (const c of comandosDoQuadro(plano)) ctx.store.exec(c);
  });
  useUi.setState((s) => ({ selection: [plano.quadroId!], selectedLevel: null, status: traduzir(lang, 'm54_colocado', { nome: plano.nome ?? '' }), previewTick: s.previewTick + 1 }));
  return plano.quadroId;
}

/** Entra na colocação ao vivo do quadro. `false` quando a família não existe. */
export function iniciarQuadroEletrico(store: ProjectStore = editor.store): boolean {
  const lang = useI18n.getState().lang;
  if (!store.project.componentFamilies?.[ID_QUADRO_ELETRICO] && !familiaDaBiblioteca(ID_QUADRO_ELETRICO)) {
    useUi.setState({ status: traduzir(lang, 'm54_familia_ausente') });
    return false;
  }
  const ok = iniciarInsercaoBloco(ID_QUADRO_ELETRICO, 'clique', store, { aoConfirmar: (ctx) => gravarQuadroEletrico(ctx) });
  if (ok) useUi.setState({ status: traduzir(lang, 'm54_status_insercao') });
  return ok;
}
