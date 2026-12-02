import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { useUi } from '../editor/state.ts';
import { FileMenu } from './FileMenu.tsx';
import { Properties } from './Properties.tsx';
import { Group } from './fields.tsx';

const REACT_MEMO_SYMBOL = Symbol.for('react.memo');

describe('otimização de Properties, Group e FileMenu', () => {
  it('Group fechado não monta os filhos até ser aberto', () => {
    let filhoRenders = 0;
    function FilhoPesado() {
      filhoRenders += 1;
      return createElement('div', { id: 'filho-pesado' }, 'conteudo');
    }

    const closedHtml = renderToStaticMarkup(
      createElement(Group, { title: 'Identidade', stateKey: 'test-closed-grp', open: false }, createElement(FilhoPesado)),
    );
    expect(filhoRenders).toBe(0);
    expect(closedHtml).not.toContain('filho-pesado');

    const openHtml = renderToStaticMarkup(
      createElement(Group, { title: 'Identidade', stateKey: 'test-open-grp', open: true }, createElement(FilhoPesado)),
    );
    expect(filhoRenders).toBe(1);
    expect(openHtml).toContain('filho-pesado');
  });

  it('FileMenu fechado devolve vazio sem montar conteúdo interno', () => {
    const prev = useUi.getState().fileMenu;
    useUi.setState({ fileMenu: false });
    const html = renderToStaticMarkup(createElement(FileMenu));
    expect(html).toBe('');
    expect((FileMenu as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    useUi.setState({ fileMenu: prev });
  });

  it('Properties é memoizado com React.memo', () => {
    expect((Properties as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
  });
});
