/**
 * Testes da área reservada ao render nativo (r02).
 *
 * Convenção do repositório (sem jsdom): markup via `react-dom/server` em ambiente `node` — o
 * retângulo em si é conferido pelo observador puro em `../../render/viewport/useViewportRect.test.ts`
 * (com ResizeObserver e rAF simulados; o efeito não roda em render estático, e é isso que se quer
 * aqui). Interessa o contrato público: um único div `arn-*`, estado traduzido por cima, sem canvas
 * nem imagem, e sem CSS inline (`UI §1.6`).
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { t } from '../../editor/i18n.ts';
import type { AreaRenderNativaProps } from './AreaRenderNativa.tsx';
import { AreaRenderNativa, formatarFpsArea } from './AreaRenderNativa.tsx';

const markup = (props: Partial<AreaRenderNativaProps> = {}): string =>
  renderToStaticMarkup(
    createElement(AreaRenderNativa, {
      estado: 'interactive',
      amostras: 128,
      fps: 60,
      aoMudarRetangulo: vi.fn(),
      ...props,
    }),
  );

describe('AreaRenderNativa — markup', () => {
  it('é um único div com as classes arn-*, sem canvas, imagem nem CSS inline', () => {
    const html = markup();
    expect(html.startsWith('<div class="arn-area"')).toBe(true);
    expect(html.match(/<div/g) ?? []).toHaveLength(1);
    expect(html).not.toContain('<canvas');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('style=');
    expect(html).toContain('<span class="arn-estado"');
  });

  it('mostra estado, amostras e fps em pt (valores literais)', () => {
    expect(markup()).toContain('Interativo · 128 amostras · 60 fps');
    expect(markup({ estado: 'refining', amostras: 4, fps: 24 })).toContain('Refinando · 4 amostras · 24 fps');
    expect(markup({ estado: 'converged', amostras: 1024, fps: 0 })).toContain('Convergido · 1024 amostras · 0 fps');
  });

  it('formatarFpsArea arredonda e absorve valores inválidos', () => {
    expect(formatarFpsArea(59.6)).toBe('60 fps');
    expect(formatarFpsArea(Number.NaN)).toBe('0 fps');
    expect(formatarFpsArea(-3)).toBe('0 fps');
  });

  it('r09: com o alvo, o HUD mostra a fração do acumulado; sem ele, só a contagem', () => {
    expect(markup({ estado: 'refining', amostras: 320, amostrasAlvo: 1024, fps: 59.9 })).toContain(
      'Refinando · 320/1024 amostras · 60 fps',
    );
    expect(markup({ amostras: 128, amostrasAlvo: 0 })).toContain('128 amostras');
  });

  it('0.2.8: durante a captura final o contador de amostras sai do texto (só no tooltip)', () => {
    const html = markup({ estado: 'refining', amostras: 510, amostrasAlvo: 1024, fps: 30, ocultarAmostras: true });
    expect(html).toContain('>Refinando · 30 fps<');
    expect(html).not.toMatch(/>[^<]*510[^<]*</);
    expect(html).toContain('title="510/1024 amostras"');
  });

  it('r09: o div é focável (a entrada de câmera monta nele no modo nativo)', () => {
    expect(markup()).toContain('tabindex="0"');
  });
});

describe('AreaRenderNativa — i18n nos 7 idiomas', () => {
  it('os três estados e as amostras existem com valores próprios em cada idioma', () => {
    expect(t('pt', 'rv_area_estado_interativo')).toBe('Interativo');
    expect(t('en', 'rv_area_estado_interativo')).toBe('Interactive');
    expect(t('es', 'rv_area_estado_interativo')).toBe('Interactivo');
    expect(t('de', 'rv_area_estado_interativo')).toBe('Interaktiv');
    expect(t('fr', 'rv_area_estado_interativo')).toBe('Interactif');
    expect(t('it', 'rv_area_estado_interativo')).toBe('Interattivo');
    expect(t('pl', 'rv_area_estado_interativo')).toBe('Interaktywny');

    expect(t('pt', 'rv_area_estado_refinando')).toBe('Refinando');
    expect(t('en', 'rv_area_estado_refinando')).toBe('Refining');
    expect(t('es', 'rv_area_estado_refinando')).toBe('Refinando');
    expect(t('de', 'rv_area_estado_refinando')).toBe('Verfeinerung');
    expect(t('fr', 'rv_area_estado_refinando')).toBe('Affinage');
    expect(t('it', 'rv_area_estado_refinando')).toBe('Affinamento');
    expect(t('pl', 'rv_area_estado_refinando')).toBe('Ulepszanie');

    expect(t('pt', 'rv_area_estado_convergido')).toBe('Convergido');
    expect(t('en', 'rv_area_estado_convergido')).toBe('Converged');
    expect(t('es', 'rv_area_estado_convergido')).toBe('Convergido');
    expect(t('de', 'rv_area_estado_convergido')).toBe('Konvergiert');
    expect(t('fr', 'rv_area_estado_convergido')).toBe('Convergé');
    expect(t('it', 'rv_area_estado_convergido')).toBe('Convergito');
    expect(t('pl', 'rv_area_estado_convergido')).toBe('Zbieżny');

    expect(t('pt', 'rv_area_amostras', { n: 32 })).toBe('32 amostras');
    expect(t('en', 'rv_area_amostras', { n: 32 })).toBe('32 samples');
    expect(t('es', 'rv_area_amostras', { n: 32 })).toBe('32 muestras');
    expect(t('de', 'rv_area_amostras', { n: 32 })).toBe('32 Samples');
    expect(t('fr', 'rv_area_amostras', { n: 32 })).toBe('32 échantillons');
    expect(t('it', 'rv_area_amostras', { n: 32 })).toBe('32 campioni');
    expect(t('pl', 'rv_area_amostras', { n: 32 })).toBe('32 próbek');

    expect(t('pt', 'rv_area_amostras_alvo', { n: 32, m: 128 })).toBe('32/128 amostras');
    expect(t('en', 'rv_area_amostras_alvo', { n: 32, m: 128 })).toBe('32/128 samples');
    expect(t('es', 'rv_area_amostras_alvo', { n: 32, m: 128 })).toBe('32/128 muestras');
    expect(t('de', 'rv_area_amostras_alvo', { n: 32, m: 128 })).toBe('32/128 Samples');
    expect(t('fr', 'rv_area_amostras_alvo', { n: 32, m: 128 })).toBe('32/128 échantillons');
    expect(t('it', 'rv_area_amostras_alvo', { n: 32, m: 128 })).toBe('32/128 campioni');
    expect(t('pl', 'rv_area_amostras_alvo', { n: 32, m: 128 })).toBe('32/128 próbek');
  });
});
