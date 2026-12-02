import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { useUi } from '../../editor/state.ts';
import { Dock } from '../Dock.tsx';
import { OptionsBar } from '../OptionsBar.tsx';
import { StatusBar } from '../StatusBar.tsx';
import { TitleBar } from '../TitleBar.tsx';
import { ViewControlBar } from '../ViewControlBar.tsx';
import { ViewTabs } from '../ViewTabs.tsx';
import { Ribbon } from '../Ribbon.tsx';
import { FitRow, type FitItem } from './FitRow.tsx';
import { PanelView } from './parts.tsx';

const REACT_MEMO_SYMBOL = Symbol.for('react.memo');

describe('otimização da faixa (FitRow / Ribbon / casca)', () => {
  it('FitRow renderiza cada item uma única vez sem árvore oculta .fit-measure', () => {
    let mounts = 0;
    function ItemProbe({ label }: { label: string }) {
      mounts += 1;
      return createElement('button', { type: 'button', className: 'rtab' }, label);
    }

    const items: FitItem[] = [
      { key: 'a', node: createElement(ItemProbe, { label: 'Arquitetura' }) },
      { key: 'b', node: createElement(ItemProbe, { label: 'Estrutura' }) },
      { key: 'c', node: createElement(ItemProbe, { label: 'Vista' }) },
    ];

    const html = renderToStaticMarkup(
      createElement(FitRow, {
        items,
        className: 'rtabs-fit',
        ariaLabel: 'Abas',
        measureScope: 'pt',
        moreLabel: 'Mais',
        moreContent: '»',
        popClass: 'tabs',
      }),
    );

    expect(mounts).toBe(3);
    expect(html).not.toContain('fit-measure');
    expect(html.match(/class="fit-cell"/g)).toHaveLength(3);
  });

  it('Ribbon e componentes irmãos da casca são memoizados para não re-renderizar em cascata', () => {
    expect((Ribbon as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((FitRow as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((PanelView as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((TitleBar as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((OptionsBar as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((StatusBar as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((ViewTabs as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((ViewControlBar as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
    expect((Dock as unknown as { $$typeof?: symbol }).$$typeof).toBe(REACT_MEMO_SYMBOL);
  });

  it('trocar aba da faixa altera apenas o campo ribbon sem sujar view, seleção ou propsOpen', () => {
    const before = useUi.getState();
    const nextTab = before.ribbon === 'arquitetura' ? 'estrutura' : 'arquitetura';
    useUi.setState({ ribbon: nextTab });
    const after = useUi.getState();

    expect(after.ribbon).toBe(nextTab);
    expect(after.selection).toBe(before.selection);
    expect(after.view).toBe(before.view);
    expect(after.propsOpen).toBe(before.propsOpen);
    expect(after.browserOpen).toBe(before.browserOpen);
    useUi.setState({ ribbon: before.ribbon });
  });
});
