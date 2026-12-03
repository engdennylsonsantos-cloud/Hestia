/**
 * W76 — `quality.sharpness` no fio do protocolo (`render.settings.set`/jobs).
 *
 * Espelha o Rust: bloco ausente não entra na forma limpa (hash antigo preservado), bloco presente
 * guarda `enabled`/`strength` e materializa os defaults do `serde` (ligado, 0,4) no subgrupo.
 * O validador recusa força fora de 0…1 com `invalid_settings`, sem clamp.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canonicalJson, renderSettingsHash } from './renderHash.ts';
import { cleanRenderSettings } from './renderProtocolShape.ts';
import { validateRenderSettings } from './renderProtocolValidators.ts';

const raw = JSON.parse(
  readFileSync(new URL('../../../tests/render/contract/fixtures/settings.default.json', import.meta.url), 'utf8'),
) as Record<string, unknown> & { $schema?: string };
const { $schema: _schema, ...settings } = raw;

/** Hash do settings sem `sharpness` (vetor canônico T-V1-007). */
const LEGACY_HASH = 'blake3:59aec54408d46a33605854ebc63dbfc89cf35424b3064639540e4c351b9718f7';

const withSharpness = (sharpness: unknown): Record<string, unknown> => ({
  ...settings,
  quality: { ...(settings.quality as Record<string, unknown>), sharpness },
});

const cleanSharpness = (value: unknown): unknown =>
  ((cleanRenderSettings(value).quality as Record<string, unknown>) ?? {}).sharpness;

describe('W76 — sharpness chega ao fio', () => {
  it('cleanRenderSettings mantém `{ enabled: false, strength: 0.7 }`', () => {
    const clean = cleanRenderSettings(withSharpness({ enabled: false, strength: 0.7 }));
    expect(cleanSharpness(clean)).toEqual({ enabled: false, strength: 0.7 });
    expect(canonicalJson(clean)).toContain('"sharpness":{"enabled":false,"strength":0.7}');
  });

  it('sem o bloco o JSON canônico/hash fica igual ao de hoje', () => {
    const clean = cleanRenderSettings(settings);
    expect(cleanSharpness(clean)).toBeUndefined();
    expect(canonicalJson(clean.quality)).not.toContain('"sharpness"');
    expect(renderSettingsHash(clean)).toBe(LEGACY_HASH);
  });

  it('valor fora de 0..1 é recusado pelo validador (sem clamp)', () => {
    for (const strength of [-0.1, 1.5, Number.NaN]) {
      const issues = validateRenderSettings(withSharpness({ enabled: true, strength }));
      expect(issues.map((issue) => [issue.code, issue.field])).toContainEqual([
        'invalid_settings',
        'quality.sharpness.strength',
      ]);
    }
    expect(validateRenderSettings(withSharpness({ enabled: true, strength: 0 }))).toEqual([]);
    expect(validateRenderSettings(withSharpness({ enabled: false, strength: 1 }))).toEqual([]);
  });
});
