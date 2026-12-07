import type { ActionResult } from '@hestia/action-api';
import { editor } from '../../../editor/controller.ts';
import { fmtDate, t as translate, useI18n } from '../../../editor/i18n.ts';
import { sheetsPerLevelAction } from '../../../editor/sheetInsert.ts';
import { useUi } from '../../../editor/state.ts';
import { activateView } from '../../../editor/viewTabActions.ts';
import { t } from '../model.ts';
import { applyAction, callAction } from './bridge.ts';
import type { ActionDef } from './ctx.ts';

/** Id devolvido pela ação (o registro entrega o resultado como dado JSON). */
function idDoResultado(result: ActionResult): string | null {
  const r = result.result;
  if (typeof r === 'object' && r !== null && !Array.isArray(r) && typeof r.id === 'string') return r.id;
  return null;
}

/**
 * Botão "Prancha" → ação `prancha.criar`, com o mesmo nome e carimbo de antes, e abre a prancha criada. O número
 * segue a série existente dentro da própria ação.
 */
export async function createSheet(): Promise<void> {
  const lang = useI18n.getState().lang;
  try {
    const result = await callAction('prancha.criar', {
      name: translate(lang, 'cvs_new_sheet'),
      titleBlock: {
        project: editor.project.name,
        client: '',
        author: '',
        date: fmtDate(lang, new Date()),
        revision: '0',
      },
    });
    applyAction(result, translate(lang, 'cvs_undo_create_sheet'));
    const sheetId = idDoResultado(result);
    if (sheetId) activateView({ kind: 'sheet', sheetId });
    useUi.setState({ status: { key: 'shr_status_sheet_created' } });
  } catch (e) {
    useUi.setState({ status: e instanceof Error ? e.message : { key: 'shr_status_op_rejected' } });
  }
}

/** Pranchas: criar, adicionar vista, publicar e a prancha por nível. */
export const sheetActions = {
  newSheet: {
    label: t('Prancha', 'Sheet'),
    icon: 'sheet',
    run: () => void createSheet(),
  },
  // PEDIDO: `viewport.adicionar` cobre UMA vista com a moldura padrão; o diálogo insere várias com a moldura do
  // conteúdo e 10 mm de afastamento, num passo só (`insertViewsWithMode`). Falta uma ação de inserção em lote.
  addViewSheet: {
    label: t('Adicionar vista', 'Add View'),
    icon: 'plan',
    hint: t('Adiciona plantas, cortes ou o 3D à prancha aberta.', 'Adds plans, sections or the 3D to the open sheet.'),
    run: () => {
      const s = useUi.getState();
      if (s.view !== 'sheet' || !s.sheetId) {
        useUi.setState({ status: { key: 'shr_status_open_sheet_first' } });
        return;
      }
      useUi.setState({ dialog: 'addView', dialogArg: s.sheetId });
    },
  },
  // Publicação/UI: escolha e ordem das pranchas e o PDF por prancha não são operação de projeto (sem ação).
  publishSheets: {
    label: t('Publicar pranchas', 'Publish Sheets'),
    icon: 'sheet',
    hint: t('Escolhe as pranchas, a ordem e um PDF por prancha.', 'Pick sheets, order and one PDF per sheet.'),
    run: () => useUi.setState({ dialog: 'publish', dialogArg: null }),
  },
  // Publicação/UI: a prancha por nível é um lote de criação + vistas com nome e moldura próprios (sem ação).
  sheetsPerLevel: {
    label: t('Prancha por nível', 'Sheet per Level'),
    icon: 'sheet',
    hint: t('Cria uma prancha A3 com a planta de cada nível do projeto.', 'Creates an A3 sheet with each level plan.'),
    run: () => {
      try {
        const ids = sheetsPerLevelAction(editor.store);
        const first = ids[0];
        if (first) activateView({ kind: 'sheet', sheetId: first });
        useUi.setState({ status: ids.length === 1 ? { key: 'shr_status_sheet_per_level' } : { key: 'shr_status_sheets_per_level', args: { n: ids.length } } });
      } catch (e) {
        useUi.setState({ status: e instanceof Error ? e.message : { key: 'shr_status_op_rejected' } });
      }
    },
  },
} satisfies Record<'newSheet' | 'addViewSheet' | 'publishSheets' | 'sheetsPerLevel', ActionDef>;
