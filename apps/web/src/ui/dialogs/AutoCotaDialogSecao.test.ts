import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { AutoCotaDialog } from './AutoCotaDialog.tsx';

afterEach(() => {
  useUi.setState({ view: 'plan', sectionId: null, selection: [] });
});

describe('Cotas automáticas no corte/elevação (D-12)', () => {
  it('mostra as opções verticais configuráveis e não usa controles nativos', () => {
    editor.store.exec({ type: 'addView', view: { id: 'corte', name: 'Corte', kind: 'section', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, depth: 2 } });
    useUi.setState({ view: 'section', sectionId: 'corte', dialog: 'cotasAuto', selection: [] });
    const html = renderToStaticMarkup(createElement(AutoCotaDialog));
    expect(html).toContain('Alturas entre níveis');
    expect(html).toContain('Peitoris e vergas dos vãos');
    expect(html).toContain('À direita');
    expect(html).toContain('À esquerda');
    expect(html).toContain('Nos dois lados');
    expect(html).toContain('kit-lista');
  });

  it('na planta mostra as opções de contornos e cadeias internas (D-7)', () => {
    useUi.setState({ view: 'plan', sectionId: null, dialog: 'cotasAuto', selection: [] });
    const html = renderToStaticMarkup(createElement(AutoCotaDialog));
    expect(html).toContain('Incluir contornos de lajes e coberturas (com balanços)');
    expect(html).toContain('Incluir cadeias internas principais');
  });
});
