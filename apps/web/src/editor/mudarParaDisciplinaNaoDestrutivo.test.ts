import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, makePlanView, ProjectStore } from '@hestia/model';
import { editor } from './controller.ts';
import { mudarParaDisciplina, ofertarMudancaDeDisciplina, useOfertaDisciplina } from './ofertaDisciplina.ts';
import { useUi } from './state.ts';

/*
 * Auditoria P2-3: "Mudar para <disciplina>" numa planta de disciplina já definida (por exemplo a do Preventivo de
 * incêndio) abre/cria a planta da disciplina pedida em vez de reescrever a disciplina da planta atual.
 */

const PREV = 'pv_prev';
const HID = 'pv_hid';

function projeto(): ProjectStore {
  const store = new ProjectStore(createEmptyProject('p2-3'));
  store.exec({ type: 'addProjectDiscipline', discipline: { id: 'preventivo', name: 'Preventivo de incêndio' } });
  store.exec({ type: 'setLevelDiscipline', levelId: 'lv_0', discipline: 'arquitetura' });
  store.exec({ type: 'addPlanView', plan: makePlanView({ id: PREV, levelId: 'lv_0', name: 'Térreo - Preventivo de incêndio', discipline: 'preventivo' }) });
  store.exec({ type: 'addPlanView', plan: makePlanView({ id: HID, levelId: 'lv_0', name: 'Térreo - Hidrossanitário', discipline: 'hidrossanitario' }) });
  return store;
}

beforeEach(() => {
  const store = projeto();
  editor.load(store.project, 'p2-3.hestia.json');
  useUi.setState({ view: 'plan', planKind: 'floor', levelId: 'lv_0', planViewId: PREV, selection: [], status: '' });
});

afterEach(() => {
  useOfertaDisciplina.getState().limpar();
  useUi.setState({ view: 'plan', planKind: 'floor', levelId: 'lv_0', planViewId: null, selection: [], status: '' });
});

describe('"Mudar para <disciplina>" não destrói a planta de disciplina atual (P2-3)', () => {
  it('na planta do Preventivo, muda para Hidrossanitário abrindo a planta dele e deixando a de incêndio intacta', () => {
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', ['h_n']);
    mudarParaDisciplina('hidrossanitario');

    const incendio = editor.project.planViews!.find((v) => v.id === PREV)!;
    expect(incendio.discipline).toBe('preventivo');
    expect(incendio.name).toBe('Térreo - Preventivo de incêndio');

    const ativa = useUi.getState().planViewId;
    expect(ativa).not.toBe(PREV);
    expect(editor.project.planViews!.find((v) => v.id === ativa)?.discipline).toBe('hidrossanitario');
    // A disciplina da planta padrão do nível também não foi reescrita.
    expect(editor.project.levels.find((l) => l.id === 'lv_0')!.discipline).toBe('arquitetura');
  });

  it('reaproveita a planta Hidrossanitário que já existe no pavimento (não duplica)', () => {
    const antes = editor.project.planViews!.length;
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', []);
    mudarParaDisciplina('hidrossanitario');
    expect(useUi.getState().planViewId).toBe(HID);
    expect(editor.project.planViews).toHaveLength(antes);
  });

  it('na planta da mesma disciplina não cria outra nem muda a disciplina', () => {
    useUi.setState({ planViewId: HID });
    const antes = editor.project.planViews!.length;
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', []);
    mudarParaDisciplina('hidrossanitario');
    expect(useUi.getState().planViewId).toBe(HID);
    expect(editor.project.planViews).toHaveLength(antes);
    expect(editor.project.planViews!.find((v) => v.id === HID)?.discipline).toBe('hidrossanitario');
  });

  it('na planta padrão do nível a troca de disciplina da vista continua valendo', () => {
    useUi.setState({ planViewId: null });
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', []);
    mudarParaDisciplina('hidrossanitario');
    expect(editor.project.levels.find((l) => l.id === 'lv_0')!.discipline).toBe('hidrossanitario');
    expect(editor.project.planViews!.find((v) => v.id === PREV)?.discipline).toBe('preventivo');
  });
});
