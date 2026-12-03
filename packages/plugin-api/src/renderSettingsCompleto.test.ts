/**
 * Ficha r11 — ida-e-volta do esquema com TODOS os blocos opcionais preenchidos.
 *
 * A mesma fixture (`packages/model/fixtures/render-settings-completo.json`) é lida pelo Rust em
 * `render-service/src/settings.rs`; aqui provamos que a projeção do fio não descarta nenhum bloco
 * e que o hash canônico é o mesmo literal dos dois lados.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderSettingsHash } from './renderHash.ts';
import { cleanRenderSettings } from './renderProtocolShape.ts';
import { validateRenderSettings } from './renderProtocolValidators.ts';

const fixture = JSON.parse(
  readFileSync(new URL('../../model/fixtures/render-settings-completo.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

/** Hash literal também conferido pelo teste Rust `settings_completo_hash_e_o_mesmo_da_ts`. */
const FIXTURE_HASH = 'blake3:94eeb63d29564740c4ce25131cd2b3437d42c03f603437ea6fb5efcdbaadad9b';

const OPTIONAL_BLOCKS = ['lens', 'lighting', 'textures', 'photo'] as const;
const OPTIONAL_QUALITY = ['edges', 'idleRefinement', 'movingRenderScale', 'sharpness', 'aiDenoise'] as const;

describe('r11 — settings completo preserva todos os blocos opcionais', () => {
  it('a projeção limpa mantém cada bloco (falha lista o que foi descartado)', () => {
    const clean = cleanRenderSettings(fixture) as Record<string, unknown>;
    const quality = clean.quality as Record<string, unknown>;
    const missing = [
      ...OPTIONAL_BLOCKS.filter((key) => clean[key] === undefined),
      ...OPTIONAL_QUALITY.filter((key) => quality[key] === undefined).map((key) => `quality.${key}`),
    ];
    expect(missing, `campos descartados: ${missing.join(', ')}`).toEqual([]);
    expect(clean.atmosphere).toHaveProperty('volumetric');
    expect(validateRenderSettings(clean)).toEqual([]);
  });

  it('hash canônico da fixture é o mesmo literal do Rust', () => {
    expect(renderSettingsHash(cleanRenderSettings(fixture))).toBe(FIXTURE_HASH);
  });
});
