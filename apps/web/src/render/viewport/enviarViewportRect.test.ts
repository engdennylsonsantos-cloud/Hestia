/**
 * Testes do envio do retângulo ao host Tauri (r05).
 *
 * Convenção do repositório (ambiente `node`, sem jsdom): o `invoke` é **simulado** e injetado por
 * parâmetro; a detecção padrão é conferida pendurando `__TAURI__`/`__TAURI_INTERNALS__` em
 * `globalThis` como o webview faz. Valores esperados sempre literais.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMANDO_VIEWPORT_RECT, enviarViewportRect, invokeDoViewport } from './enviarViewportRect.ts';
import type { ViewportRect } from './useViewportRect.ts';

const RECT: ViewportRect = {
  x: 8,
  y: 24,
  width: 640,
  height: 360,
  scale: 2,
  visible: true,
  occluders: [{ x: 100, y: 24, width: 200, height: 46 }],
};

interface JanelaComTauri {
  __TAURI__?: unknown;
  __TAURI_INTERNALS__?: unknown;
}

const janela = globalThis as JanelaComTauri;

afterEach(() => {
  delete janela.__TAURI__;
  delete janela.__TAURI_INTERNALS__;
});

describe('enviarViewportRect — invoke simulado', () => {
  it('dentro do Tauri chama render_viewport_rect com { rect } literal e aceita', async () => {
    const invoke = vi.fn(async () => null);
    const ok = await enviarViewportRect(RECT, () => invoke);
    expect(ok).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('render_viewport_rect', {
      rect: {
        x: 8,
        y: 24,
        width: 640,
        height: 360,
        scale: 2,
        visible: true,
        occluders: [{ x: 100, y: 24, width: 200, height: 46 }],
      },
    });
  });

  it('fora do Tauri (sem invoke) não faz nada: não chama, não lança, devolve false', async () => {
    const invoke = vi.fn(async () => null);
    const ok = await enviarViewportRect(RECT, () => null);
    expect(ok).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('host que rejeita (comando ausente) não vira rejeição não tratada', async () => {
    const invoke = vi.fn(async () => {
      throw new Error('render_viewport_rect not registered');
    });
    await expect(enviarViewportRect(RECT, () => invoke)).resolves.toBe(false);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('a detecção padrão usa __TAURI__.core.invoke (v2, comGlobalTauri)', async () => {
    const invoke = vi.fn(async () => null);
    janela.__TAURI__ = { core: { invoke } };
    await expect(enviarViewportRect(RECT)).resolves.toBe(true);
    expect(invoke).toHaveBeenCalledWith(COMANDO_VIEWPORT_RECT, { rect: RECT });
  });

  it('a detecção padrão cai para __TAURI_INTERNALS__.invoke', async () => {
    const invoke = vi.fn(async () => null);
    janela.__TAURI_INTERNALS__ = { invoke };
    expect(invokeDoViewport()).toBe(invoke);
    await expect(enviarViewportRect(RECT)).resolves.toBe(true);
  });

  it('sem nada pendurado na janela (navegador/node), invokeDoViewport é null e o envio é no-op', async () => {
    expect(invokeDoViewport()).toBeNull();
    await expect(enviarViewportRect(RECT)).resolves.toBe(false);
  });
});
