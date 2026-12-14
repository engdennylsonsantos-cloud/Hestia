/**
 * 0.2.9 — validador TS da óptica de meio (`optics`): transmissão difusa, absorção por profundidade e ondulação.
 * Espelha `render-core::validate::validate_material` (mesmos `code`/`field`).
 */
import { describe, expect, it } from 'vitest';
import { validateSceneMaterial133, type SceneMaterial } from './index.ts';

const base: SceneMaterial = { id: 'm', name: 'Água', color: '#3f9fd0', gloss: 0.85, opacity: 0.55 };
const chaves = (m: SceneMaterial) => validateSceneMaterial133(m).map((i) => `${i.code}:${i.field}`);

describe('0.2.9 — optics do material', () => {
  it('água e voil válidos são aceitos', () => {
    expect(chaves({ ...base, ior: 1.33, optics: { absorption: { color: '#2a7f8f', distance: 2 }, ripple: { amplitude: 0.003, wavelength: 0.35, phase: 1.5 } } })).toEqual([]);
    expect(chaves({ ...base, optics: { diffuseTransmission: 1 } })).toEqual([]);
    expect(chaves({ ...base, optics: { ripple: { amplitude: 0 } } })).toEqual([]);
  });

  it('cada campo fora da faixa é uma recusa com o campo do Rust', () => {
    expect(chaves({ ...base, optics: { diffuseTransmission: 1.1 } })).toEqual(['invalid_scene:materials.optics.diffuseTransmission']);
    expect(chaves({ ...base, optics: { absorption: { color: 'azul', distance: 2 } } })).toEqual(['invalid_scene:materials.optics.absorption.color']);
    expect(chaves({ ...base, optics: { absorption: { color: '#2a7f8f', distance: 0 } } })).toEqual(['invalid_scene:materials.optics.absorption.distance']);
    expect(chaves({ ...base, optics: { absorption: { color: '#2a7f8f', distance: 100.5 } } })).toEqual(['invalid_scene:materials.optics.absorption.distance']);
    expect(chaves({ ...base, optics: { ripple: { amplitude: 0.051 } } })).toEqual(['invalid_scene:materials.optics.ripple.amplitude']);
    expect(chaves({ ...base, optics: { ripple: { amplitude: 0.01, wavelength: 0.04 } } })).toEqual(['invalid_scene:materials.optics.ripple.wavelength']);
    expect(chaves({ ...base, optics: { ripple: { amplitude: 0.01, wavelength: 5.1 } } })).toEqual(['invalid_scene:materials.optics.ripple.wavelength']);
    expect(chaves({ ...base, optics: { ripple: { amplitude: 0.01, phase: Number.NaN } } })).toEqual(['invalid_scene:materials.optics.ripple.phase']);
  });

  it('sem optics a validação é a de antes', () => {
    expect(chaves(base)).toEqual([]);
  });
});
