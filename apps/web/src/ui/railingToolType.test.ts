import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToolTypeProps } from './ToolTypeProps.tsx';
import { hasPlacementProperties } from './PlacementProperties.tsx';

vi.mock('../editor/controller.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../editor/controller.ts')>();
  return { ...actual, useProject: () => actual.editor.project };
});

describe('ferramenta Guarda-corpo: tipo e "Editar" na paleta', () => {
  it('mostra o seletor de tipo e o botão de editar o tipo', () => {
    const html = renderToStaticMarkup(createElement(ToolTypeProps, { tool: 'railing' }));
    expect(html).toContain('id="prop-railingtype"');
    expect(html).toContain('id="prop-railingtype-edit"');
  });

  it('tem propriedades de colocação (nível-alvo)', () => {
    expect(hasPlacementProperties('railing')).toBe(true);
  });
});
