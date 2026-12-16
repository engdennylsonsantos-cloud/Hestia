import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// `useProject` depende de useSyncExternalStore; na renderização estática lemos o store direto (padrão dos testes de janela).
vi.mock('../../editor/controller.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../editor/controller.ts')>();
  return { ...actual, useProject: () => actual.editor.store.project, useProjectVersion: () => 0 };
});

import { createEmptyProject, LINE_STYLE_PROJECAO, makePlanView, PROJECTION_DEFAULT_ID } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { useI18n } from '../../editor/i18n.ts';
import { planDialogTarget } from '../../editor/viewIdentity.ts';
import { ProjectionsDialog } from './ProjectionsDialog.tsx';

const html = (target: string): string => renderToStaticMarkup(createElement(ProjectionsDialog, { target }));

beforeEach(() => {
  useI18n.setState({ lang: 'pt' });
  editor.load(createEmptyProject(), 'teste.hestia.json');
});

describe('diálogo Projeções (issue #64, etapa 1)', () => {
  it('sem linhas, a tabela fica vazia e a ação de adicionar continua disponível', () => {
    const out = html(planDialogTarget('lv_0'));
    expect(out).not.toContain('data-projection=');
    expect(out).toContain('Adicionar planta');
  });

  it('com a projeção ligada, a linha mostra nível acima, contorno externo e estilo de projeção', () => {
    editor.store.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [{ id: PROJECTION_DEFAULT_ID, source: { levelId: 'lv_1' }, content: 'outline', styleId: LINE_STYLE_PROJECAO }] });
    const out = html(planDialogTarget('lv_0'));
    expect(out).toContain(`data-projection="${PROJECTION_DEFAULT_ID}"`);
    expect(out).toContain('>Pavimento 2</option>');
    expect(out).toContain('>Contorno externo</option>');
    expect(out).toContain('>Projeção acima</option>');
    expect(out).toContain('Adicionar planta');
  });

  it('as origens saem agrupadas por disciplina e, dentro dela, por planta', () => {
    editor.store.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_est', levelId: 'lv_0', discipline: 'estrutura', name: 'Térreo - Estrutura' }) });
    editor.store.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [{ id: 'proj_on', source: { levelId: 'lv_1' }, content: 'outline', styleId: LINE_STYLE_PROJECAO }] });
    const out = html(planDialogTarget('lv_0'));
    expect(out).toContain('<optgroup label="Arquitetura">');
    expect(out).toContain('<optgroup label="Estrutura">');
    expect(out).toContain('Térreo - Estrutura');
  });

  it('na planta de disciplina usa o alvo da própria planta', () => {
    editor.store.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_est', levelId: 'lv_0', discipline: 'estrutura', name: 'Térreo - Estrutura' }) });
    editor.store.exec({ type: 'setPlanProjections', levelId: 'lv_0', planId: 'pv_est', projections: [] });
    expect(html(planDialogTarget('lv_0', 'pv_est'))).toContain('Térreo - Estrutura</span>');
    expect(html(planDialogTarget('lv_0', 'pv_est'))).not.toContain('data-projection=');
  });

  it('lista vazia apaga a linha da tabela (projeção desligada)', () => {
    editor.store.exec({ type: 'setPlanProjections', levelId: 'lv_0', projections: [] });
    expect(html(planDialogTarget('lv_0'))).not.toContain('data-projection=');
  });
});
