import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { makePlanView } from '@hestia/model';
import { editor } from './controller.ts';
import { definirDisciplinaDaVistaAtiva, mudarParaDisciplina, ofertarMudancaDeDisciplina, useOfertaDisciplina } from './ofertaDisciplina.ts';
import { useUi } from './state.ts';
import { presencaParaPublicar } from '../collab/useCollabIntegration.ts';
import { visibilityOf } from './viewVisibility.ts';

/*
 * Decisão 0063: uma disciplina por vista, a da propriedade. Nada de valor pessoal de sessão; a barra não oferece um segundo seletor.
 */

const repousar = (): void => {
  useUi.setState({
    view: 'plan', planKind: 'floor', levelId: 'lv_0', areaPlanId: null, planViewId: null, sectionId: null,
    view3dViewId: null, viewTemp: {}, selection: [], minhaDisciplina: null,
  });
};

afterEach(() => { repousar(); useOfertaDisciplina.getState().limpar(); });

describe('disciplina única por vista (decisão 0063)', () => {
  it('a barra de vista não tem mais o seletor "Minha disciplina"', () => {
    const fonte = readFileSync(new URL('../ui/ViewControlBar.tsx', import.meta.url), 'utf8');
    expect(fonte).not.toMatch(/minhaDisciplina/);
    expect(fonte).not.toMatch(/shc_my_discipline/);
  });

  it('na planta padrão grava Level.discipline e o tom passa a seguir a vista (a sessão antiga é ignorada)', () => {
    editor.newProject('house2');
    useUi.setState({ minhaDisciplina: 'eletrico' });
    expect(definirDisciplinaDaVistaAtiva('estrutura')).toBe(true);
    expect(editor.project.levels.find((l) => l.id === 'lv_0')!.discipline).toBe('estrutura');
    const vis = visibilityOf(editor.project, useUi.getState());
    expect(vis.toneCategories.wall).toBe('halftone');
    expect(vis.toneCategories.column).toBe('normal');
  });

  it('na planta de disciplina grava PlanView.discipline', () => {
    editor.newProject('house2');
    editor.store.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_est', levelId: 'lv_0', name: 'Estrutura', discipline: 'arquitetura' }) });
    useUi.setState({ planViewId: 'pv_est' });
    expect(definirDisciplinaDaVistaAtiva('estrutura')).toBe(true);
    expect(editor.project.planViews?.find((v) => v.id === 'pv_est')?.discipline).toBe('estrutura');
  });

  it('"Mudar para" altera a disciplina da vista no projeto e mantém a seleção', () => {
    editor.newProject('house2');
    useUi.setState({ selection: [] });
    ofertarMudancaDeDisciplina('hidrossanitario', 'aviso', ['tubo1']);
    mudarParaDisciplina('hidrossanitario');
    expect(editor.project.levels.find((l) => l.id === 'lv_0')!.discipline).toBe('hidrossanitario');
    expect(useUi.getState().selection).toEqual(['tubo1']);
    expect(useOfertaDisciplina.getState().oferta).toBeNull();
  });

  it('3D sem disciplina mostra todas, mesmo com um valor de sessão antigo', () => {
    editor.newProject('house2');
    useUi.setState({ view: '3d', minhaDisciplina: 'estrutura' });
    const vis = visibilityOf(editor.project, useUi.getState());
    expect(vis.toneCategories).toEqual({});
    expect(vis.apresentacoes).toEqual({});
  });

  it('a presença publica a disciplina da vista e ignora o valor de sessão antigo', () => {
    const base = { view: 'plan' as const, levelId: 'lv_0', sectionId: null, sheetId: null, selection: [] };
    expect(presencaParaPublicar({ ...base, discipline: 'estrutura', minhaDisciplina: 'eletrico' }).discipline).toBe('estrutura');
    expect(presencaParaPublicar({ ...base, minhaDisciplina: 'eletrico' }).discipline).toBeUndefined();
  });
});
