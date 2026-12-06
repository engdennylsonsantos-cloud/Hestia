/** Paridade do `settingsHash` com o Rust para o settings do projeto real (ver `hash_float_roundtrip.rs`). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanRenderSettings, renderSettingsHash } from '@hestia/plugin-api';

describe('settingsHash do projeto real', () => {
  it('casa com o hash canônico que o Rust calcula (float com 17 dígitos)', () => {
    const bruto = readFileSync(new URL('../../../../../tests/render/fixtures/settings.projeto-escuro.json', import.meta.url), 'utf8');
    expect(renderSettingsHash(cleanRenderSettings(JSON.parse(bruto)))).toBe(
      'blake3:f6efe6ac270fe397601752f69694d76c91cb23ff7c1f42739dd9370f64cf4d13',
    );
  });
});
