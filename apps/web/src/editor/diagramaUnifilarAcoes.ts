import { sheetOf, type Id, type ProjectStore } from '@hestia/model';
import { t, useI18n } from './i18n.ts';
import { activateView } from './viewTabActions.ts';
import { addSheetAction } from './sheetActions.ts';
import { addViewsAction, naturalScaleOf } from './sheetInsert.ts';
import { useUi } from './state.ts';

/*
 * Ação "Diagrama unifilar" do navegador e do quadro de cargas: escolhe a prancha de destino (a aberta, a primeira ou uma
 * nova) e insere o diagrama do quadro como vista. O desenho não é copiado para o projeto: a vista guarda só a origem
 * (o quadro), então continua acompanhando os circuitos. Um único passo de desfazer.
 */

export interface ResultadoDiagramaNaPrancha {
  sheetId: Id;
  viewportId: Id;
  /** Número da prancha, para a mensagem de status. */
  numero: string;
}

/** Prancha de destino: a pedida, a aberta, a primeira do projeto ou uma nova (nessa ordem). */
export function pranchaDoDiagrama(store: ProjectStore, sheetId?: Id): Id {
  if (sheetId !== undefined && sheetOf(store.project, sheetId)) return sheetId;
  const aberta = useUi.getState();
  if (aberta.view === 'sheet' && aberta.sheetId !== null && sheetOf(store.project, aberta.sheetId)) return aberta.sheetId;
  const primeira = store.project.sheets?.[0]?.id;
  return primeira ?? addSheetAction(store);
}

/**
 * Insere o diagrama unifilar do quadro (`quadroId` ausente = "Sem quadro") na prancha e abre a prancha. Lança Error com
 * a recusa do motor (quadro inexistente, vista que não cabe) sem gravar nada parcial.
 */
export function inserirDiagramaNaPrancha(store: ProjectStore, quadroId: Id | null, sheetId?: Id): ResultadoDiagramaNaPrancha {
  const destino = pranchaDoDiagrama(store, sheetId);
  const view = { kind: 'unifilar' as const, ...(quadroId === null ? {} : { quadroId }) };
  const [viewportId] = addViewsAction(store, destino, [{ view, scale: naturalScaleOf(store.project, view) }]);
  if (viewportId === undefined) throw new Error(t(useI18n.getState().lang, 'm67_unifilar_erro'));
  activateView({ kind: 'sheet', sheetId: destino });
  return { sheetId: destino, viewportId, numero: sheetOf(store.project, destino)?.number ?? '' };
}
