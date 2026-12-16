import { duplicateViewCommand, insertSectionVertex, removeSectionVertex, sectionPoints, simplifySectionVertices, viewNameIssue, type Discipline, type Id, type ProjectStore, type SectionView } from '@hestia/model';
import { t, useI18n, type Lang } from './i18n.ts';
import { useUi } from './state.ts';

/** Altera uma vista pelos comandos validados; devolve a mensagem de recusa, ou null. */
export function updateViewAction(store: ProjectStore, id: Id, patch: Partial<Omit<SectionView, 'id'>>): string | null {
  try {
    store.exec({ type: 'updateView', id, patch }, 'edc_undo_change_view');
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : t(useI18n.getState().lang, 'edc_change_refused');
  }
}

/** Remove um vértice da linha de corte/elevação e limpa repetidos/colineares, num passo de desfazer. */
export function removeSectionVertexAction(store: ProjectStore, id: Id, index: number): string | null {
  const view = store.project.views.find((v) => v.id === id);
  if (!view) return null;
  const verts = removeSectionVertex(view.vertices ?? [], index);
  if (!verts) return null;
  const pts = sectionPoints(store.project, view);
  const simplified = simplifySectionVertices(pts.a, pts.b, verts);
  return updateViewAction(store, id, { vertices: simplified.length > 0 ? simplified : undefined });
}

/** Insere um vértice projetado na linha de corte/elevação (fica colinear até o usuário mover/apagar). */
export function insertSectionVertexAction(store: ProjectStore, id: Id, segmentIndex: number, at: { x: number; y: number }): string | null {
  const view = store.project.views.find((v) => v.id === id);
  if (!view) return null;
  const pts = sectionPoints(store.project, view);
  const verts = insertSectionVertex(pts.a, pts.b, view.vertices, segmentIndex, at);
  if (!verts) return null;
  return updateViewAction(store, id, { vertices: verts });
}

/** Renomeia com a mesma validação do comando; nome vazio ou repetido fica na barra de estado. */
export function renameViewAction(store: ProjectStore, id: Id, name: string): boolean {
  const clean = name.trim();
  const issue = viewNameIssue(store.project.views, clean, id);
  if (issue) {
    useUi.setState({ status: issue });
    return false;
  }
  const err = updateViewAction(store, id, { name: clean });
  if (err) useUi.setState({ status: err });
  return err === null;
}

/** Exclui a vista e os viewports que a mostram, num único passo de desfazer. */
export function deleteViewAction(store: ProjectStore, id: Id): void {
  const v = store.project.views.find((x) => x.id === id);
  if (!v) return;
  store.exec({ type: 'deleteView', id });
  useUi.setState({ status: { key: 'edc_view_deleted', args: { name: v.name } } });
}

export interface DuplicateViewResult {
  id: Id;
  name: string;
}

/**
 * Duplica uma vista de corte/elevação num passo de desfazer: cópia independente (com as anotações) ou dependente da
 * origem (`dependent`). A dependente pode nascer em outra disciplina (`discipline`), como no menu "Esta vista nesta
 * disciplina"; sem ela, herda a da origem. Devolve o id/nome criados ou a mensagem de recusa.
 */
export function duplicateViewAction(
  store: ProjectStore,
  id: Id,
  opts: { dependent?: boolean; discipline?: Discipline; lang?: Lang } = {},
): DuplicateViewResult | { error: string } {
  const lang = opts.lang ?? useI18n.getState().lang;
  try {
    const cmd = duplicateViewCommand(store.project, id, { dependent: opts.dependent, discipline: opts.discipline, lang });
    store.exec(cmd, opts.dependent ? 'edc_undo_duplicate_view_dependent' : 'edc_undo_duplicate_view', lang);
    return { id: cmd.view.id, name: cmd.view.name };
  } catch (e) {
    return { error: e instanceof Error ? e.message : t(lang, 'edc_change_refused') };
  }
}
