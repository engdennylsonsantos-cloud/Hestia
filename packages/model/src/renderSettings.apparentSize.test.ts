import { describe, expect, it } from 'vitest';
import { cleanRenderSettings } from '@hestia/plugin-api';
import { LOCALIZACAO_ZERO } from './localizacao.ts';
import {
  DEFAULT_RENDER_ATMOSPHERE,
  DEFAULT_RENDER_SUN,
  effectiveSunSize,
  normalizeRenderBlock,
  renderOf,
  renderSettingsHash,
  renderSettingsOf,
} from './renderSettings.ts';

describe('tamanho aparente Lua/Sol — modelo e serialização', () => {
  it('projeto antigo sem sunSize abre com 1× e preserva o hash legado', () => {
    const legacyProject = {
      localizacao: LOCALIZACAO_ZERO,
      render: {
        version: 1 as const,
        atmosphere: {
          ...DEFAULT_RENDER_ATMOSPHERE,
          sun: { intensity: 1, moonIntensity: 1, moonSize: 1, starBrightness: 1 },
        },
      },
    };
    const loaded = renderOf(legacyProject as never);
    expect(loaded.atmosphere.sun.moonSize).toBe(1);
    expect(loaded.atmosphere.sun.sunSize).toBeUndefined();
    expect(effectiveSunSize(loaded.atmosphere.sun)).toBe(1);

    const wire = renderSettingsOf({ render: loaded, localizacao: LOCALIZACAO_ZERO });
    expect(wire.atmosphere.sun.sunSize).toBeUndefined();

    const withExplicitOne = renderSettingsOf({
      render: {
        ...loaded,
        atmosphere: {
          ...loaded.atmosphere,
          sun: { ...loaded.atmosphere.sun, sunSize: 1 },
        },
      },
      localizacao: LOCALIZACAO_ZERO,
    });
    expect(withExplicitOne.atmosphere.sun.sunSize).toBeUndefined();
    expect(renderSettingsHash(wire)).toBe(renderSettingsHash(withExplicitOne));
    const cleaned = cleanRenderSettings(wire) as { atmosphere?: { sun?: { sunSize?: number } } };
    expect(cleaned.atmosphere?.sun?.sunSize).toBeUndefined();
  });

  it('salvar e abrir mantém moonSize (0,5..8) e sunSize (1..8) fora de 1×', () => {
    const rawSaved = JSON.parse(
      JSON.stringify({
        version: 1,
        atmosphere: {
          ...DEFAULT_RENDER_ATMOSPHERE,
          sun: { ...DEFAULT_RENDER_SUN, moonSize: 6.5, sunSize: 4.3 },
        },
      }),
    ) as Record<string, unknown>;

    const norm = normalizeRenderBlock(rawSaved, { localizacao: LOCALIZACAO_ZERO });
    expect(norm.invalid).toEqual([]);
    expect(norm.render.atmosphere.sun.moonSize).toBe(6.5);
    expect(norm.render.atmosphere.sun.sunSize).toBe(4.3);

    const wire = renderSettingsOf({ render: norm.render, localizacao: LOCALIZACAO_ZERO });
    expect(wire.atmosphere.sun.moonSize).toBe(6.5);
    expect(wire.atmosphere.sun.sunSize).toBe(4.3);
  });

  it('recusa valores fora de faixa sem clamp silencioso', () => {
    const badMoon = normalizeRenderBlock(
      { version: 1, atmosphere: { sun: { ...DEFAULT_RENDER_SUN, moonSize: 9.2 } } },
      { localizacao: LOCALIZACAO_ZERO },
    );
    expect(badMoon.invalid.some((k) => k.includes('moonSize'))).toBe(true);

    const badSunHigh = normalizeRenderBlock(
      { version: 1, atmosphere: { sun: { ...DEFAULT_RENDER_SUN, sunSize: 8.5 } } },
      { localizacao: LOCALIZACAO_ZERO },
    );
    expect(badSunHigh.invalid.some((k) => k.includes('sunSize'))).toBe(true);

    const badSunLow = normalizeRenderBlock(
      { version: 1, atmosphere: { sun: { ...DEFAULT_RENDER_SUN, sunSize: 0.5 } } },
      { localizacao: LOCALIZACAO_ZERO },
    );
    expect(badSunLow.invalid.some((k) => k.includes('sunSize'))).toBe(true);
  });
});
