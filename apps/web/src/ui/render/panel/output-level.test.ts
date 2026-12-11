/**
 * 0.2.8 — Saída: níveis da imagem final (Rascunho / Boa / Alta / Máxima), tempo estimado escalado pela
 * resolução, "Avançado" recolhido com o campo de amostras (1–1024) e o rótulo "Personalizado".
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_RENDER_OUTPUT, RENDER_DESKTOP_LIMITS } from '@hestia/model';
import { t } from '../../../editor/i18n.ts';
import { OutputSection } from './OutputSection.tsx';
import { SAMPLES_LIMITS, samplesProblem } from './limits.ts';

const markup = (output: Partial<typeof DEFAULT_RENDER_OUTPUT>, onCommit = vi.fn()): string =>
  renderToStaticMarkup(
    createElement(OutputSection, {
      output: { ...DEFAULT_RENDER_OUTPUT, ...output },
      capture: 'capture',
      capabilities: { limits: RENDER_DESKTOP_LIMITS, outputDir: true },
      advanced: false,
      onCommit,
    }),
  );

const botao = (html: string, id: string): string => html.match(new RegExp(`<button[^>]*id="rp-quality-${id}"[^>]*>.*?</button>`))?.[0] ?? '';

describe('0.2.8 — níveis da imagem final no painel Saída', () => {
  it('mostra os 4 níveis com o tempo estimado em Full HD e "Alto" marcado por padrão', () => {
    // premissa atualizada: liberado pelo dono 11/12
    const html = markup({});
    expect(html).toContain('role="radiogroup"');
    expect(botao(html, 'draft')).toContain('Rápido');
    expect(botao(html, 'draft')).toContain('≈ 17 s');
    expect(botao(html, 'good')).toContain('Bom');
    expect(botao(html, 'good')).toContain('≈ 20 s');
    expect(botao(html, 'high')).toContain('Alto');
    expect(botao(html, 'high')).toContain('≈ 25 s');
    expect(botao(html, 'max')).toContain('Máximo');
    expect(botao(html, 'max')).toContain('≈ 58 s');
    expect(botao(html, 'high')).toContain('aria-checked="true"');
    for (const id of ['draft', 'good', 'max']) expect(botao(html, id)).toContain('aria-checked="false"');
    expect(html).not.toContain('data-testid="quality-custom"');
  });

  it('o texto deixa claro que o tempo é estimativa e a barra de 65 536 sumiu', () => {
    const html = markup({});
    expect(html).toContain('Tempos estimados');
    expect(html).not.toContain('65 536');
  });

  it('o tempo escala com a resolução escolhida', () => {
    // premissa atualizada: liberado pelo dono 11/12
    const html = markup({ width: 3840, height: 2160 });
    expect(botao(html, 'draft')).toContain('≈ 68 s');
    expect(botao(html, 'good')).toContain('≈ 80 s');
    expect(botao(html, 'max')).toContain('≈ 232 s');
  });

  it('cada nível marca o seu quando as amostras casam', () => {
    // premissa atualizada: liberado pelo dono 11/12
    for (const [samples, id] of [[8, 'draft'], [16, 'good'], [32, 'high'], [128, 'max']] as const) {
      expect(botao(markup({ samples, level: undefined }), id)).toContain('aria-checked="true"');
    }
  });

  it('valor fora dos níveis mostra "Personalizado" com o número e nenhum nível marcado', () => {
    const html = markup({ samples: 200, level: 'custom' });
    expect(html).toContain('data-testid="quality-custom"');
    expect(html).toContain('Personalizado: 200 amostras');
    expect(html.match(/aria-checked="true"/g)).toBeNull();
  });

  it('"Avançado" fica recolhido e traz o campo de amostras', () => {
    const html = markup({ samples: 256 });
    expect(html).toMatch(/<details[^>]*id="rp-output-advanced"/);
    expect(html).not.toMatch(/<details[^>]*\bopen\b/);
    expect(html).toContain('Avançado');
    expect(html).toMatch(/id="rp-samples"[^>]*value="256"/);
    // O campo vem depois do resumo dentro do <details>.
    expect(html.indexOf('<summary')).toBeLessThan(html.indexOf('id="rp-samples"'));
    expect(html.indexOf('rp-quality-level')).toBeLessThan(html.indexOf('<details'));
  });

  it('campo de amostras: 1–1024, sem clamp e com mensagem no padrão do kit', () => {
    expect(SAMPLES_LIMITS.min).toBe(1);
    expect(SAMPLES_LIMITS.max).toBe(1024);
    expect(samplesProblem(1)).toBeNull();
    expect(samplesProblem(1024)).toBeNull();
    expect(samplesProblem(0)).toBe(t('pt', 'render.output.samples.error', { min: 1, max: 1024 }));
    expect(samplesProblem(1025)).toBe('Use um inteiro de 1 a 1024.');
    expect(samplesProblem(2.5)).not.toBeNull();
  });

  it('"Até eu parar" trava os níveis e o número', () => {
    const html = markup({ untilStopped: true });
    expect(botao(html, 'good')).toMatch(/disabled/);
    expect(html).toMatch(/id="rp-samples"[^>]*disabled/);
  });

  it('textos dos níveis existem nos 7 idiomas', () => {
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'] as const) {
      for (const k of ['draft', 'good', 'high', 'max', 'custom', 'advanced', 'etaNote'] as const) {
        expect(t(lang, `render.output.quality.${k}`).trim().length, `${lang}/${k}`).toBeGreaterThan(2);
      }
      expect(t(lang, 'render.output.quality.eta', { n: 12 })).toBe('≈ 12 s');
    }
  });
});
