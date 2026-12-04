import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// `useProject` depende de useSyncExternalStore (sem obtentor para o servidor); o mock lê o projeto do store real.
vi.mock('../editor/controller.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../editor/controller.ts')>();
  return { ...actual, useProject: () => actual.editor.store.project, useProjectVersion: () => 0 };
});

import { createEmptyProject, makeLevel, makeWall, ProjectStore, type Wall } from '@hestia/model';
import { editor } from '../editor/controller.ts';
import { WallTopFields } from './Properties.tsx';

/** Térreo 0, 2º 3, 3º 6 e 4º 9. */
function projeto(): ProjectStore {
  const p = createEmptyProject();
  p.levels = [
    makeLevel({ id: 'lv_0', name: 'Térreo', elevation: 0 }),
    makeLevel({ id: 'lv_1', name: '2º', elevation: 3 }),
    makeLevel({ id: 'lv_2', name: '3º', elevation: 6 }),
    makeLevel({ id: 'lv_3', name: '4º', elevation: 9 }),
  ];
  return new ProjectStore(p);
}

const render = (id: string): string => {
  const wall = editor.project.elements[id] as Wall;
  return renderToStaticMarkup(createElement(WallTopFields, { walls: [wall] }));
};

beforeEach(() => editor.load(createEmptyProject(), 'teste.hestia.json'));

describe('painel de restrição superior no estilo Revit (P4)', () => {
  it('com nível de topo mostra Restrição superior, Desloc. superior e Altura (calculada) somente leitura', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, topLevelId: 'lv_2' }) });
    editor.load(s.project, 'teste.hestia.json');
    const html = render('w1');
    expect(html).toContain('Restrição superior');
    expect(html).toContain('Desloc. superior');
    expect(html).toContain('Altura (calculada)');
    expect(html).toContain('prow ro');
    expect(html).not.toContain('Altura desconectada');
    // Só níveis acima da base (2º = 3 m): o Térreo e o próprio 2º ficam fora.
    expect(html).not.toContain('Até Térreo');
    expect(html).not.toContain('Até 2º');
    expect(html).toContain('Até 3º');
  });

  it('sem conexão mostra Altura desconectada editável e nenhuma altura calculada', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 2.8 }) });
    editor.load(s.project, 'teste.hestia.json');
    const html = render('w1');
    expect(html).toContain('Altura desconectada');
    expect(html).toContain('id="p-height"');
    expect(html).not.toContain('Altura (calculada)');
    expect(html).not.toContain('Desloc. superior');
  });

  it('topo abaixo da base aparece como opção marcada (abaixo da base)', () => {
    const s = projeto();
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_2', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, topLevelId: 'lv_2' }) });
    editor.load(s.project, 'teste.hestia.json');
    const html = render('w1');
    expect(html).toContain('Até 3º (abaixo da base)');
  });
});
