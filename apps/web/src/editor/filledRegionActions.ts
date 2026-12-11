import { filledRegionTypesDefault, filledRegionTypesOf, type FilledRegionType, type Id, type ProjectStore } from '@hestia/model';
import { useI18n } from './i18n.ts';

export interface FilledRegionTypeEdit { ok: boolean; error: string | null }
const OK: FilledRegionTypeEdit = { ok: true, error: null };
const falha = (e: unknown): FilledRegionTypeEdit => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/**
 * Roda a edição num passo só: a transação guarda o que já foi feito mesmo quando um comando lança (a semeadura dos tipos
 * embutidos, por exemplo), então a falha desfaz esse passo parcial e o projeto fica como estava.
 */
function emUmPasso(store: ProjectStore, label: string, fn: () => void): FilledRegionTypeEdit {
  const antes = store.project;
  try {
    store.transaction(label, fn);
    return OK;
  } catch (e) {
    if (store.project !== antes) store.undo();
    return falha(e);
  }
}

/** Cria ou altera um tipo de região preenchida (um passo de desfazer); a primeira edição grava antes os embutidos no idioma da interface. */
export function saveFilledRegionType(store: ProjectStore, type: FilledRegionType): FilledRegionTypeEdit {
  const lang = useI18n.getState().lang;
  return emUmPasso(store, 'frd_undo_edit', () => {
    if (!store.project.filledRegionTypes?.length) for (const x of filledRegionTypesDefault(lang)) store.exec({ type: 'upsertFilledRegionType', regionType: x }, 'frd_undo_edit', lang);
    store.exec({ type: 'upsertFilledRegionType', regionType: type }, 'frd_undo_edit', lang);
  });
}

/** Exclui um tipo; em uso, as regiões dele passam para `reassignTo` no mesmo passo. O último tipo nunca é excluído. */
export function deleteFilledRegionType(store: ProjectStore, id: Id, reassignTo?: Id): FilledRegionTypeEdit {
  const lang = useI18n.getState().lang;
  return emUmPasso(store, 'frd_undo_delete', () => {
    if (!store.project.filledRegionTypes?.length) for (const x of filledRegionTypesDefault(lang)) store.exec({ type: 'upsertFilledRegionType', regionType: x }, 'frd_undo_delete', lang);
    store.exec({ type: 'removeFilledRegionType', id, ...(reassignTo ? { reassignTo } : {}) }, 'frd_undo_delete', lang);
  });
}

/** Primeiro id `frt_uN` livre. */
export function nextFilledRegionTypeId(store: ProjectStore): Id {
  const used = new Set(filledRegionTypesOf(store.project).map((x) => x.id));
  for (let i = 1; ; i += 1) if (!used.has(`frt_u${i}`)) return `frt_u${i}`;
}
