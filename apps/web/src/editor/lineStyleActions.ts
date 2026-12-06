import { lineStylesDefault, lineStylesOf, type Id, type LineStyle, type ProjectStore } from '@hestia/model';
import { useI18n } from './i18n.ts';

export interface LineStyleEdit { ok: boolean; error: string | null }
const OK: LineStyleEdit = { ok: true, error: null };
const falha = (e: unknown): LineStyleEdit => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/**
 * Roda a edição num passo só. A transação do modelo guarda o que já foi feito mesmo quando um comando lança (a semeadura dos
 * estilos embutidos, por exemplo), então a falha desfaz esse passo parcial: o projeto fica exatamente como estava.
 */
function emUmPasso(store: ProjectStore, label: string, fn: () => void): LineStyleEdit {
  const antes = store.project;
  try {
    store.transaction(label, fn);
    return OK;
  } catch (e) {
    if (store.project !== antes) store.undo();
    return falha(e);
  }
}

/** Cria ou altera um estilo (um passo de desfazer). No primeiro uso grava antes os embutidos, já no idioma da interface. */
export function saveLineStyle(store: ProjectStore, style: LineStyle): LineStyleEdit {
  const lang = useI18n.getState().lang;
  return emUmPasso(store, 'ls_undo_edit', () => {
    if (!store.project.lineStyles?.length) for (const s of lineStylesDefault(lang)) store.exec({ type: 'upsertLineStyle', style: s }, 'ls_undo_edit', lang);
    store.exec({ type: 'upsertLineStyle', style }, 'ls_undo_edit', lang);
  });
}

/** Exclui um estilo; se estiver em uso, as linhas passam para `reassignTo` no mesmo passo. */
export function deleteLineStyle(store: ProjectStore, id: Id, reassignTo?: Id): LineStyleEdit {
  const lang = useI18n.getState().lang;
  return emUmPasso(store, 'ls_undo_delete', () => {
    if (!store.project.lineStyles?.length) for (const s of lineStylesDefault(lang)) store.exec({ type: 'upsertLineStyle', style: s }, 'ls_undo_delete', lang);
    store.exec({ type: 'removeLineStyle', id, ...(reassignTo ? { reassignTo } : {}) }, 'ls_undo_delete', lang);
  });
}

/** Primeiro id `ls_uN` livre. */
export function nextLineStyleId(store: ProjectStore): Id {
  const used = new Set(lineStylesOf(store.project).map((s) => s.id));
  for (let i = 1; ; i += 1) if (!used.has(`ls_u${i}`)) return `ls_u${i}`;
}
