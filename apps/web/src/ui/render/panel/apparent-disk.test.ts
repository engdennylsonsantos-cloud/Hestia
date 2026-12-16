import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_RENDER_ATMOSPHERE, DEFAULT_RENDER_SUN } from '@hestia/model';
import { useI18n } from '../../../editor/i18n.ts';
import { CeuSection } from './CeuSection.tsx';
import { APPARENT_DISK_LIMITS } from './limits.ts';

describe('painel Céu — tamanho aparente de Lua e Sol', () => {
  it('faixas aceitam 0,5..8× para Lua e 1..8× para Sol com passo 0,1', () => {
    expect(APPARENT_DISK_LIMITS.moonMin).toBe(0.5);
    expect(APPARENT_DISK_LIMITS.moonMax).toBe(8);
    expect(APPARENT_DISK_LIMITS.sunMin).toBe(1);
    expect(APPARENT_DISK_LIMITS.sunMax).toBe(8);
    expect(APPARENT_DISK_LIMITS.step).toBe(0.1);
    expect(APPARENT_DISK_LIMITS.default).toBe(1);
  });

  it('mostra o selo "não realista" apenas quando != 1× (pt/en/es)', () => {
    const atDefault = renderToStaticMarkup(
      createElement(CeuSection, {
        atmosphere: { ...DEFAULT_RENDER_ATMOSPHERE },
        onCommit: vi.fn(),
      }),
    );
    expect(atDefault).toContain('id="rp-sky-apparent-sun"');
    expect(atDefault).toContain('id="rp-sky-apparent-moon"');
    expect(atDefault).not.toContain('data-nonrealistic="sun"');
    expect(atDefault).not.toContain('data-nonrealistic="moon"');

    const prevLang = useI18n.getState().lang;
    const prevInitialLang = useI18n.getInitialState().lang;
    try {
      for (const [lang, expected] of [
        ['pt', 'não realista'],
        ['en', 'non-realistic'],
        ['es', 'no realista'],
      ] as const) {
        useI18n.getInitialState().lang = lang;
        useI18n.setState({ lang });
        const scaled = renderToStaticMarkup(
          createElement(CeuSection, {
            atmosphere: {
              ...DEFAULT_RENDER_ATMOSPHERE,
              sun: { ...DEFAULT_RENDER_SUN, moonSize: 3.5, sunSize: 6.0 },
            },
            onCommit: vi.fn(),
          }),
        );
        expect(scaled).toContain('data-nonrealistic="sun"');
        expect(scaled).toContain('data-nonrealistic="moon"');
        expect(scaled).toContain(expected);
      }
    } finally {
      useI18n.getInitialState().lang = prevInitialLang;
      useI18n.setState({ lang: prevLang });
    }
  });
});
