import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, makePlanView, planViewById, ProjectStore } from '@hestia/model';
import { camposDasAbas, vistaAtivaDasAbas } from '../editor/abasDaVista.ts';
import { editor } from '../editor/controller.ts';
import { viewKey, type OpenView } from '../editor/openViews.ts';
import { useUi } from '../editor/state.ts';
import { activateView, closeTab } from '../editor/viewTabActions.ts';
import { menuDaPlantaDeDisciplina, vistaDaPlantaDeDisciplina } from './browser/PlantasDeDisciplina.tsx';

/**
 * Barra de abas (ViewTabs) com DUAS plantas do mesmo pavimento: cada aba guarda a vista exata (`planViewId`), o clique
 * em cada uma reabre a planta certa (nunca a padrão de Arquitetura) e fechar uma não fecha a outra. O navegador de
 * projeto abre a planta de disciplina dela (duplo clique/`Abrir`), não a planta padrão do nível.
 */

const HIDRO = 'pv_h';
const ELETRICO = 'pv_e';

function iniciar(): void {
  const store = new ProjectStore(createEmptyProject());
  store.exec({ type: 'addPlanView', plan: makePlanView({ id: HIDRO, levelId: 'lv_0', name: 'Térreo - Hidrossanitário', discipline: 'hidrossanitario' }) });
  store.exec({ type: 'addPlanView', plan: makePlanView({ id: ELETRICO, levelId: 'lv_0', name: 'Térreo - Elétrico', discipline: 'eletrico' }) });
  editor.load(store.project, 'teste.hestia.json');
}

/** Aba aberta de uma planta, como o `ViewTabs` a recebe em `openViews`. */
function abaDaPlanta(planViewId: string): OpenView {
  const v = useUi.getState().openViews.find((x) => viewKey(x) === `pv:${planViewId}`);
  if (!v) throw new Error(`aba ${planViewId} não está aberta`);
  return v;
}

/** Vista ativa vista pela barra de abas (o destaque e o `onClick` saem daqui). */
function ativa(): OpenView | null {
  return vistaAtivaDasAbas(camposDasAbas(useUi.getState()));
}

beforeEach(iniciar);

afterEach(() => useUi.setState({ view: 'plan', planKind: 'floor', levelId: 'lv_0', areaPlanId: null, planViewId: null, view3dViewId: null, sectionId: null, sheetId: null, faceView: null, selection: [] }));

describe('barra de abas: duas plantas do mesmo nível', () => {
  it('cada aba guarda o planViewId e o clique em cada uma ativa a planta exata (nunca a padrão)', () => {
    activateView({ kind: 'plan', levelId: 'lv_0', planViewId: HIDRO });
    activateView({ kind: 'plan', levelId: 'lv_0', planViewId: ELETRICO });
    expect(useUi.getState().openViews.map(viewKey)).toEqual(['plan:lv_0', 'pv:pv_h', 'pv:pv_e']);

    // Clique na aba da hidrossanitária: o mesmo `activateView(v)` que o `ViewTabs` usa.
    activateView(abaDaPlanta(HIDRO));
    expect(useUi.getState().planViewId).toBe(HIDRO);
    expect(ativa()).toEqual({ kind: 'plan', levelId: 'lv_0', planViewId: HIDRO });

    // Clique na aba da elétrica: troca para ela sem perder a outra.
    activateView(abaDaPlanta(ELETRICO));
    expect(useUi.getState().planViewId).toBe(ELETRICO);
    expect(ativa()).toEqual({ kind: 'plan', levelId: 'lv_0', planViewId: ELETRICO });
    expect(useUi.getState().openViews.map(viewKey)).toEqual(['plan:lv_0', 'pv:pv_h', 'pv:pv_e']);

    // Volta para a primeira: a aba continua guardando o id próprio.
    activateView(abaDaPlanta(HIDRO));
    expect(useUi.getState().planViewId).toBe(HIDRO);
    expect(viewKey(ativa()!)).toBe('pv:pv_h');
  });

  it('fechar a aba de uma planta não fecha a outra nem troca a ativa', () => {
    activateView({ kind: 'plan', levelId: 'lv_0', planViewId: HIDRO });
    activateView({ kind: 'plan', levelId: 'lv_0', planViewId: ELETRICO });

    closeTab(abaDaPlanta(HIDRO));
    expect(useUi.getState().openViews.map(viewKey)).toEqual(['plan:lv_0', 'pv:pv_e']);
    expect(useUi.getState().planViewId).toBe(ELETRICO);

    closeTab(abaDaPlanta(ELETRICO));
    expect(useUi.getState().openViews.map(viewKey)).toEqual(['plan:lv_0']);
    expect(useUi.getState().planViewId).toBeNull();
  });

  it('o navegador abre a planta de disciplina exata (duplo clique/"Abrir"), não a padrão do nível', () => {
    const hidro = planViewById(editor.project, HIDRO)!;
    const eletrico = planViewById(editor.project, ELETRICO)!;

    activateView(vistaDaPlantaDeDisciplina(hidro));
    expect(useUi.getState().planViewId).toBe(HIDRO);
    expect(ativa()).toEqual({ kind: 'plan', levelId: 'lv_0', planViewId: HIDRO });

    menuDaPlantaDeDisciplina(eletrico, 'pt', () => undefined)[0]!.run!();
    expect(useUi.getState().planViewId).toBe(ELETRICO);
    expect(ativa()).toEqual({ kind: 'plan', levelId: 'lv_0', planViewId: ELETRICO });
    expect(useUi.getState().openViews.map(viewKey)).toEqual(['plan:lv_0', 'pv:pv_h', 'pv:pv_e']);
  });
});
