/**
 * M3 — confirmação do reset (F1.15; `UI §7.1`/`§7.12`), sem DOM.
 *
 * Total sempre pergunta; seção pergunta só acima de 3 campos alterados. O diálogo é injetado, então o
 * teste prova a decisão sem `window.confirm`.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PROJECT_RENDER_QUALITY,
  DEFAULT_RENDER_ATMOSPHERE,
  DEFAULT_RENDER_GROUND,
  DEFAULT_RENDER_OUTPUT,
  DEFAULT_RENDER_SHADOWS,
} from '@hestia/model';
import { panelChangedBySection, type RenderPanelRender } from './RenderPanel.tsx';
import { DEFAULT_PANEL_SESSION } from './QualitySection.tsx';
import {
  RESET_SECTION_CONFIRM_AFTER,
  countChanged,
  requestReset,
  resetNeedsConfirmation,
} from './reset.ts';

describe('M3 — reset total e de seção pedem confirmação', () => {
  it('conta só os campos que divergem do padrão (arrays por conteúdo)', () => {
    const defaults = { width: 1920, height: 1080, formats: ['png'], alpha: true, dir: undefined };
    expect(countChanged({ ...defaults }, defaults, ['width', 'height', 'formats', 'alpha', 'dir'])).toBe(0);
    expect(
      countChanged({ ...defaults, width: 3840, formats: ['png', 'exr'], dir: '/tmp/x' }, defaults, [
        'width',
        'height',
        'formats',
        'alpha',
        'dir',
      ]),
    ).toBe(3);
  });

  it('seção só confirma acima do limite de UI §7.12; total confirma sempre', () => {
    expect(resetNeedsConfirmation('section', RESET_SECTION_CONFIRM_AFTER)).toBe(false);
    expect(resetNeedsConfirmation('section', RESET_SECTION_CONFIRM_AFTER + 1)).toBe(true);
    expect(resetNeedsConfirmation('all', 0)).toBe(true);
  });

  it('não grava quando o usuário recusa e grava quando aceita', () => {
    const confirm = vi.fn<(message: string) => boolean>(() => false);
    expect(requestReset('all', 0, confirm)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toContain('Restaurar todos');

    const refused = vi.fn<(message: string) => boolean>(() => false);
    expect(requestReset('section', 4, refused)).toBe(false);
    expect(refused).toHaveBeenCalledTimes(1);

    const accepted = vi.fn<(message: string) => boolean>(() => true);
    expect(requestReset('all', 2, accepted)).toBe(true);
    expect(accepted).toHaveBeenCalledTimes(1);
  });

  it('reset de seção com até 3 campos alterados segue sem diálogo', () => {
    const confirm = vi.fn<(message: string) => boolean>(() => false);
    expect(requestReset('section', 3, confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('r13/FP-13: chave de sessão removida (`previewScale`) não entra na contagem', () => {
    const defaults = { preview: 'balanced', temporalAA: true, maxFps: 60 };
    const chaves = ['preview', 'temporalAA', 'maxFps'];
    expect(countChanged({ ...defaults, previewScale: 75 }, defaults, chaves)).toBe(0);
    expect(countChanged({ ...defaults, preview: 'high', maxFps: 30 }, defaults, chaves)).toBe(2);
  });

  it('0.2.8: IA desligada (projeto antigo) não conta mais como alteração', () => {
    const base: RenderPanelRender = {
      output: { ...DEFAULT_RENDER_OUTPUT },
      quality: { ...DEFAULT_PROJECT_RENDER_QUALITY },
      shadows: { ...DEFAULT_RENDER_SHADOWS },
      ground: { ...DEFAULT_RENDER_GROUND },
      atmosphere: { ...DEFAULT_RENDER_ATMOSPHERE },
    };
    expect(panelChangedBySection(base, { ...DEFAULT_PANEL_SESSION }).output).toBe(0);
    const desligada = { ...base, quality: { ...base.quality, aiDenoise: false } };
    const contagem = panelChangedBySection(desligada, { ...DEFAULT_PANEL_SESSION });
    expect(contagem.quality).toBe(0);
    expect(contagem.output).toBe(0);
  });
});
