import type { Id, PlanProjection, ProjectStore } from '@hestia/model';
import { t, useI18n } from './i18n.ts';

export interface ProjectionEdit {
  ok: boolean;
  error: string | null;
}

const OK: ProjectionEdit = { ok: true, error: null };
const falha = (e: unknown): ProjectionEdit => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/**
 * Grava a lista de projeções da planta num passo de desfazer. `projections` vazia desenha nenhuma (o usuário apagou a
 * linha predefinida); para voltar à predefinição, o chamador passaria `undefined` — a interface só apaga linhas.
 */
export function savePlanProjections(
  store: ProjectStore,
  levelId: Id,
  planId: Id | undefined,
  projections: PlanProjection[],
): ProjectionEdit {
  const lang = useI18n.getState().lang;
  try {
    store.exec(
      { type: 'setPlanProjections', levelId, ...(planId === undefined ? {} : { planId }), projections },
      t(lang, 'proj_undo'),
      lang,
    );
    return OK;
  } catch (e) {
    return falha(e);
  }
}
