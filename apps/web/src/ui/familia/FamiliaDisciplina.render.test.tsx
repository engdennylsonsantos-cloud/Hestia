import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { useI18n } from '../../editor/i18n.ts';
import { ListaDisciplinaDaFamilia } from './FamiliaDisciplina.tsx';

/*
 * O seletor usa a Lista do kit (nunca um select nativo escrito à mão) e mostra as cinco embutidas mais a disciplina do
 * projeto. O valor atual vem da família (disciplina declarada ou padrão da categoria).
 */

function renderizar(): string {
  useI18n.setState({ lang: 'pt' });
  return renderToStaticMarkup(createElement(ListaDisciplinaDaFamilia, {
    valor: 'hidrossanitario',
    opcoes: [
      { valor: 'arquitetura', rotulo: 'Arquitetura' },
      { valor: 'estrutura', rotulo: 'Estrutura' },
      { valor: 'hidrossanitario', rotulo: 'Hidrossanitário' },
      { valor: 'eletrico', rotulo: 'Elétrico' },
      { valor: 'hvac', rotulo: 'HVAC' },
      { valor: 'piscina', rotulo: 'Piscina' },
    ],
    onChange: () => undefined,
  }));
}

describe('seletor de disciplina da família', () => {
  it('renderiza a lista do kit com as cinco embutidas e a disciplina do projeto', () => {
    const html = renderizar();
    expect(html).toContain('<select');
    expect(html).toContain('select kit-lista');
    expect(html).toContain('Arquitetura');
    expect(html).toContain('Estrutura');
    expect(html).toContain('Hidrossanitário');
    expect(html).toContain('Elétrico');
    expect(html).toContain('HVAC');
    expect(html).toContain('Piscina');
  });

  it('mostra o título do grupo e a dica das disciplinas do projeto', () => {
    const html = renderizar();
    expect(html).toContain('Disciplina da família');
    expect(html).toContain('Disciplina');
    expect(html).toContain('As disciplinas do projeto aparecem');
  });
});
