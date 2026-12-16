import { projectSheets, type Project, type SheetViewport } from '@hestia/model';
import { t, type Lang } from '../i18n.ts';
import { paperTableHeightMm, paperTablePartsOf, type PaperTableContent } from './paperTable.ts';
import type { ViewportParts } from './types.ts';

/**
 * Lista de desenhos da prancha (capa): tabela automática com número, título e revisão das pranchas do projeto, na ordem
 * da lista. Lê as pranchas na hora de montar a prancha, então acompanha qualquer número/nome/revisão alterado.
 */
export function sheetListContent(p: Pick<Project, 'sheets'>, lang: Lang = 'pt'): PaperTableContent {
  const rows = projectSheets(p).map((s) => ({ cells: [s.number, s.name, s.titleBlock.revision || '—'] }));
  return {
    title: t(lang, 'rn_sheet_drawing_list'),
    widthMm: 180,
    columns: [
      { label: t(lang, 'rn_col_no'), weight: 0.16 },
      { label: t(lang, 'rn_col_title'), weight: 0.64 },
      { label: t(lang, 'rn_col_revision'), weight: 0.2 },
    ],
    rows,
  };
}

/** Tamanho (mm de papel) da lista de desenhos, contando as pranchas do projeto. */
export function sheetListSizeMm(p: Pick<Project, 'sheets'>, lang: Lang = 'pt'): { w: number; h: number } {
  const content = sheetListContent(p, lang);
  return { w: content.widthMm, h: paperTableHeightMm(content.rows.length) };
}

/** Desenho da lista de desenhos em mm de papel, dentro da caixa da vista. */
export function sheetListPartsOf(p: Pick<Project, 'sheets'>, vp: SheetViewport, lang: Lang = 'pt'): ViewportParts {
  return paperTablePartsOf(vp, sheetListContent(p, lang), lang);
}
