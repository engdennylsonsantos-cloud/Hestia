/**
 * W35a — faixa da captura: barra, amostras feitas/total, tempos e os dois botões.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { t } from '../../editor/i18n.ts';
import { CaptureProgressBar, formatarDuracao, type CaptureProgressState } from './CaptureProgressBar.tsx';

const captura = (over: Partial<CaptureProgressState> = {}): CaptureProgressState => ({
  jobId: 'still-1',
  phase: 'rendering',
  fraction: 0.53,
  samplesDone: 3,
  totalSamples: 100,
  etaMs: 65_000,
  stage: null,
  startedAt: 1_000,
  stopRequested: false,
  ...over,
});

const markup = (state: CaptureProgressState, onCancel = vi.fn(), onStopAndSave = vi.fn()): string =>
  renderToStaticMarkup(createElement(CaptureProgressBar, { captura: state, onCancel, onStopAndSave, agora: () => 8_000 }));

describe('W35a — faixa de progresso da captura', () => {
  it('mostra UM indicador "Refinando… NN %", tempos e os botões', () => {
    const html = markup(captura());
    // Indicador único: o percentual da barra; as amostras só no tooltip, nunca como linha de texto.
    expect(html).toContain('Refinando… 53 %');
    expect(html.match(/data-testid="capture-refining"/g)).toHaveLength(1);
    expect(html).not.toContain('data-testid="capture-samples"');
    expect(html).not.toMatch(/>Amostras: 3 \/ 100</);
    expect(html).toContain('title="Amostras: 3 / 100"');
    expect(html).toContain('Decorrido: 0:07');
    // r12/FP-09: a faixa fica sobre a área de render — marcada como oclusor interino.
    expect(html).toContain('class="rv-capture" data-sobre-render=""');
    expect(html).toContain('Estimado: 1:05');
    expect(html).toContain('>Cancelar<');
    expect(html).toContain('Parar e salvar');
    expect(html).toMatch(/<progress[^>]*value="0.53"/);
  });

  it('sem alvo mostra "—" no total e ETA, e o botão vira "Salvando…" após o clique', () => {
    const html = markup(captura({ totalSamples: null, etaMs: null, stopRequested: true }));
    expect(html).toContain('title="Amostras: 3 / —"');
    expect(html).toContain('Refinando… 53 %');
    expect(html).toContain('Estimado: —');
    expect(html).toContain('Salvando…');
    expect(html).toMatch(/disabled/);
  });

  it('W75 — na preparação mostra a etapa; nas amostras a etapa some', () => {
    const preparando = markup(captura({ phase: 'preparing', fraction: 0.125, samplesDone: null, stage: 'clouds' }));
    expect(preparando).toContain('Preparando… (nuvens)');
    expect(preparando).toContain('data-testid="capture-stage"');
    expect(preparando).toMatch(/<progress[^>]*value="0.125"/);
    // Backend antigo: fase `preparing` sem `stage` ainda rende a mensagem genérica.
    expect(markup(captura({ phase: 'preparing', stage: null }))).toContain('Preparando…');
    // Na preparação não há percentual de refino (só a etapa): nunca dois indicadores juntos.
    expect(preparando).not.toContain('capture-refining');
    // Nas amostras a linha da etapa não existe mais.
    expect(markup(captura({ stage: null }))).not.toContain('data-testid="capture-stage"');
    expect(markup(captura({ stage: 'gi' }))).toContain('Preparando… (luz indireta)');
    // Na fase denoising mostra etapa dedicada do filtro IA.
    const denoising = markup(captura({ phase: 'denoising', fraction: 0.86, stage: null }));
    expect(denoising).toContain('data-testid="capture-stage"');
    expect(denoising).toContain('Removendo ruído (IA)…');
    expect(denoising).not.toContain('capture-refining');
  });

  it('percentual arredonda a fração e fica entre 0 e 100', () => {
    expect(markup(captura({ fraction: 0.2 }))).toContain('Refinando… 20 %');
    expect(markup(captura({ fraction: 0.865 }))).toContain('Refinando… 87 %');
    expect(markup(captura({ fraction: 7 }))).toContain('Refinando… 100 %');
    expect(markup(captura({ fraction: -1 }))).toContain('Refinando… 0 %');
  });

  it('o indicador existe nos 7 idiomas', () => {
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'] as const) {
      expect(t(lang, 'rv_capture_refining', { n: 40 })).toContain('40');
    }
    expect(t('en', 'rv_capture_refining', { n: 40 })).toBe('Refining… 40%');
  });

  it('formata a duração literal em m:ss', () => {
    expect(formatarDuracao(0)).toBe('0:00');
    expect(formatarDuracao(7_000)).toBe('0:07');
    expect(formatarDuracao(65_000)).toBe('1:05');
    expect(formatarDuracao(null)).toBe('—');
  });
});
