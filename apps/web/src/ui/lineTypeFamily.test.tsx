import { createRequire } from 'node:module';
import type React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LINE_STYLES_DEFAULT, type LineStyle } from '@hestia/model';
import { LineTypePreview } from './dialogs/LineTypePreview.tsx';
import { LineLengthField, LineTypeSelector, lineStyleChoices } from './LineStyleFields.tsx';
import { isToolTypeKind } from './ToolTypeProps.tsx';
import { lineTypeOptions } from './typeOptions.ts';

// No SSR os stores (useProject, zustand) precisam do snapshot de cliente (mesmo recurso do teste de todas as janelas).
vi.mock('../editor/controller.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../editor/controller.ts')>();
  return { ...real, useProject: () => real.editor.project, useProjectVersion: () => real.editor.store.version };
});
const reactReal = createRequire(import.meta.url)('react') as typeof React;
const useSesOriginal = reactReal.useSyncExternalStore;
beforeAll(() => {
  reactReal.useSyncExternalStore = ((subscribe: never, getSnapshot: never) => useSesOriginal(subscribe, getSnapshot, getSnapshot)) as typeof React.useSyncExternalStore;
});

const tipo = (extra: Partial<LineStyle> = {}): LineStyle => ({ ...LINE_STYLES_DEFAULT.find((s) => s.id === 'ls_medida')!, ...extra });

describe('Linha de detalhe como família com tipos', () => {
  it('a ferramenta Linha de detalhe tem o seletor de tipo da paleta, como as outras famílias', () => {
    expect(isToolTypeKind('detailLine')).toBe(true);
  });

  it('o seletor lista os nove tipos iniciais, com miniatura de linha, no grupo da família', () => {
    const ops = lineTypeOptions(LINE_STYLES_DEFAULT, 'Linha de detalhe');
    expect(ops.map((o) => o.name)).toEqual(['Fina', 'Média', 'Grossa', 'Oculta', 'Eixo', 'Projeção acima', 'Demolir', 'Limite de lote', 'Medida']);
    expect(ops.every((o) => o.family === 'Linha de detalhe' && o.subject.kind === 'line')).toBe(true);
    expect(lineStyleChoices({}, 'en').map((s) => s.name)[0]).toBe('Thin');
    expect(lineStyleChoices({ lineStyles: [tipo({ name: 'Meu' })] }, 'en').map((s) => s.name)).toEqual(['Meu']);
  });

  it('seletor e campo de comprimento renderizam com "Editar tipo" e as três opções', () => {
    const sel = renderToStaticMarkup(createElement(LineTypeSelector, { p: {}, triggerId: 'prop-linetype', styleId: 'ls_eixo', onSelect: () => undefined }));
    expect(sel).toContain('id="prop-linetype"');
    expect(sel).toContain('id="prop-linetype-edit"');
    expect(sel).toContain('Eixo');
    const len = renderToStaticMarkup(createElement(LineLengthField, { p: {}, id: 'x-len', styleId: 'ls_medida', showLength: undefined, onShowLength: () => undefined }));
    expect(len).toContain('Herdar do estilo (Sim)');
  });

  it('a prévia mostra o padrão, a cor e, quando liga o comprimento, o texto do tipo', () => {
    const html = renderToStaticMarkup(createElement(LineTypePreview, { type: tipo({ pattern: 'dash-dot', color: '#112233', prefix: 'L=', unit: 'cm', precision: 1 }) }));
    expect(html).toContain('stroke-dasharray');
    expect(html).toContain('#112233');
    expect(html).toContain('L=350,0 cm');
    const sem = renderToStaticMarkup(createElement(LineTypePreview, { type: tipo({ showLength: false, pattern: 'solid' }) }));
    expect(sem).not.toContain('<text');
    expect(sem).not.toContain('stroke-dasharray');
    expect(renderToStaticMarkup(createElement(LineTypePreview, { type: tipo(), compact: true }))).not.toContain('<text');
  });
});
