import { isCeiling, isFloor, isRoof, isSlab, locateDetailRegion, type Id, type Project } from '@hestia/model';
import type { MenuEntry, MenuLang } from '../../editor/contextMenu.ts';
import { t } from '../../editor/i18n.ts';

/** Id da única região preenchida selecionada que mora numa planta (a de corte e elevação não abre o esboço); null nos demais casos. */
export function idRegiaoEditavel(p: Project, selection: readonly Id[]): Id | null {
  if (selection.length !== 1) return null;
  const id = selection[0]!;
  if (p.elements[id]) return null;
  const at = locateDetailRegion(p, id);
  return at && !at.sectionId ? id : null;
}

/** Id do único elemento selecionado que tem perímetro (telhado, piso, laje, forro) ou da região preenchida de planta; null nos demais casos. */
export function idPerimetroEditavel(p: Project, selection: readonly Id[]): Id | null {
  if (selection.length !== 1) return null;
  const el = p.elements[selection[0]!];
  if (isRoof(el) || isFloor(el) || isSlab(el) || isCeiling(el)) return el.id;
  return idRegiaoEditavel(p, selection);
}

/** Entrada "Editar perímetro" do menu de contexto, logo depois de "Criar semelhante" (só com um elemento editável). */
export const EDITAR_PERIMETRO_ID = 'editPerimeter';

export function comEditarPerimetro(items: MenuEntry[], lang: MenuLang, editavel: boolean): MenuEntry[] {
  const idx = items.findIndex((e) => e.id === 'createSimilar');
  if (!editavel || idx < 0) return items;
  const entrada: MenuEntry = { id: EDITAR_PERIMETRO_ID, label: t(lang, 'pro_pm_context_edit') };
  return [...items.slice(0, idx + 1), entrada, ...items.slice(idx + 1)];
}
