import { createEmptyProject, ProjectStore, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { inserirTabelaDimensionamentoHidraulico } from './sheetInsert.ts';

/* Inserção da tabela do dimensionamento hidráulico na prancha (frente c-dimens): vista de papel, sem escala de desenho. */

const loja = (): ProjectStore => new ProjectStore(createEmptyProject('t') as Project);

describe('inserir tabela do dimensionamento hidráulico na prancha', () => {
  it('cria a prancha quando não existe e coloca a vista em 1:1 de papel', () => {
    const store = loja();
    const vpId = inserirTabelaDimensionamentoHidraulico(store);
    const sheet = store.project.sheets?.[0];
    expect(sheet).toBeDefined();
    const vp = sheet?.viewports.find((v) => v.id === vpId);
    expect(vp?.view).toEqual({ kind: 'tabelaDimensionamentoHidraulico' });
    expect(vp?.scale).toBe(1);
    expect(vp?.size).toEqual({ w: 180, h: 130 });
  });

  it('usa a primeira prancha quando já existe uma', () => {
    const store = loja();
    inserirTabelaDimensionamentoHidraulico(store);
    const primeira = store.project.sheets?.[0]?.id;
    inserirTabelaDimensionamentoHidraulico(store);
    expect(store.project.sheets).toHaveLength(1);
    expect(store.project.sheets?.[0]?.id).toBe(primeira);
    expect(store.project.sheets?.[0]?.viewports).toHaveLength(2);
  });
});
