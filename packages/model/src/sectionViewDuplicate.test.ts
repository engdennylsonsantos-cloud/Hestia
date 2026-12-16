import { describe, expect, it } from 'vitest';
import {
  ProjectStore,
  createEmptyProject,
  duplicateViewCommand,
  sectionViewProjectIssues,
  type SectionView,
} from './index.ts';

const view = (patch: Partial<SectionView> = {}): SectionView => ({
  id: 'v1',
  name: 'Corte A',
  kind: 'section',
  a: { x: 0, y: 0 },
  b: { x: 4, y: 0 },
  depth: 5,
  ...patch,
});

describe('duplicar corte e elevação', () => {
  it('a cópia independente tem id e nome novos e editar uma não altera a outra', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: view({ discipline: 'estrutura' }) });
    const cmd = duplicateViewCommand(store.project, 'v1');
    expect(cmd.type).toBe('addView');
    store.exec(cmd);
    const copia = store.project.views.find((v) => v.id === cmd.view.id)!;
    expect(copia.name).toBe('Corte A cópia');
    expect(copia.discipline).toBe('estrutura');
    expect(copia.dependentOf).toBeUndefined();
    expect(copia.a).toEqual({ x: 0, y: 0 });
    expect(copia.depth).toBe(5);

    store.exec({ type: 'updateView', id: copia.id, patch: { depth: 9 } });
    expect(store.project.views.find((v) => v.id === 'v1')!.depth).toBe(5);
    expect(store.project.views.find((v) => v.id === copia.id)!.depth).toBe(9);
  });

  it('desfazer a duplicação volta ao projeto anterior num só passo', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: view() });
    store.exec(duplicateViewCommand(store.project, 'v1'));
    expect(store.project.views).toHaveLength(2);

    store.undo();
    expect(store.project.views).toHaveLength(1);
    expect(store.project.views[0]!.id).toBe('v1');
  });
});

describe('vista dependente', () => {
  it('segue a linha, a profundidade e a extensão das linhas de nível da origem', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: view() });
    const cmd = duplicateViewCommand(store.project, 'v1', { dependent: true, id: 'v2' });
    store.exec(cmd);
    const dependente = (): SectionView => store.project.views.find((v) => v.id === 'v2')!;
    expect(dependente().name).toBe('Corte A - Dependente');
    expect(dependente().dependentOf).toBe('v1');

    store.exec({
      type: 'updateView',
      id: 'v1',
      patch: { a: { x: 1, y: 2 }, b: { x: 7, y: 2 }, depth: 8, levelExtents: { lv_0: { a: 0.5, b: 3.5 } } },
    });
    expect(dependente().a).toEqual({ x: 1, y: 2 });
    expect(dependente().b).toEqual({ x: 7, y: 2 });
    expect(dependente().depth).toBe(8);
    expect(dependente().levelExtents).toEqual({ lv_0: { a: 0.5, b: 3.5 } });
  });

  it('só tem disciplina e visibilidade próprias: a geometria continua vindo da origem', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: view() });
    store.exec(duplicateViewCommand(store.project, 'v1', { dependent: true, id: 'v2' }));
    store.exec({ type: 'updateView', id: 'v2', patch: { discipline: 'eletrico', depth: 2, hidden: { elements: ['e1'] } } });

    const dependente = store.project.views.find((v) => v.id === 'v2')!;
    expect(dependente.discipline).toBe('eletrico');
    expect(dependente.hidden).toEqual({ elements: ['e1'] });
    expect(dependente.depth).toBe(5);
    expect(store.project.views.find((v) => v.id === 'v1')!.discipline).toBeUndefined();

    store.exec({ type: 'updateView', id: 'v1', patch: { depth: 12 } });
    expect(store.project.views.find((v) => v.id === 'v2')!.depth).toBe(12);
  });

  it('cria a dependente já na disciplina pedida, para o menu "Esta vista nesta disciplina"', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: view({ discipline: 'arquitetura' }) });
    store.exec(duplicateViewCommand(store.project, 'v1', { dependent: true, id: 'v2', discipline: 'hidrossanitario' }));
    expect(store.project.views.find((v) => v.id === 'v2')).toMatchObject({ dependentOf: 'v1', discipline: 'hidrossanitario' });
  });

  it('apagar a origem leva as dependentes e o desfazer devolve as duas', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: view() });
    store.exec(duplicateViewCommand(store.project, 'v1', { dependent: true, id: 'v2' }));
    store.exec({ type: 'deleteView', id: 'v1' });
    expect(store.project.views).toHaveLength(0);

    store.undo();
    expect(store.project.views.map((v) => v.id).sort()).toEqual(['v1', 'v2']);
  });
});

describe('disciplina da vista', () => {
  it('aceita qualquer disciplina declarada no projeto e recusa uma inexistente', () => {
    const p = { ...createEmptyProject(), views: [view()], disciplines: [{ id: 'gas', name: 'Gás' }] };
    expect(sectionViewProjectIssues(p, view({ discipline: 'gas' }))).toEqual([]);
    expect(sectionViewProjectIssues(p, view({ discipline: 'naoexiste' }))).toContain('Disciplina inválida: "naoexiste".');
  });
});
