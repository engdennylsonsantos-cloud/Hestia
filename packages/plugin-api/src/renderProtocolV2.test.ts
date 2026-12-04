/**
 * Contrato v2 do render (R01): `pathtrace` no refino e as mensagens aditivas
 * `viewport.rect`, `scene.delta` (upserts/removes), `render.state` e `render.stats`.
 * Valores literais do contrato; nada é calculado pelo código testado.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeRenderFrame, encodeRenderFrame } from './renderProtocolCodec.ts';
import { validateMessageShape } from './renderProtocolMessages.ts';
import {
  validateRenderSettings,
  validateRenderState,
  validateRenderStats,
  validateSceneDelta,
  validateViewportRect,
} from './renderProtocolValidators.ts';

const raw = JSON.parse(
  readFileSync(new URL('../../../tests/render/contract/fixtures/settings.default.json', import.meta.url), 'utf8'),
) as Record<string, unknown> & { $schema?: string };
const { $schema: _schema, ...settings } = raw;

const comIdle = (maxLevel: unknown): Record<string, unknown> => ({
  ...settings,
  quality: { ...(settings.quality as Record<string, unknown>), idleRefinement: { enabled: true, maxLevel } },
});

const decodeOk = (frame: unknown) => {
  const result = decodeRenderFrame(frame);
  if (!result.ok) throw new Error(`esperava decodificar, veio ${result.code}: ${result.message}`);
  return result.message;
};

describe('R01/A — quality.idleRefinement.maxLevel aceita pathtrace', () => {
  it('valida settings com maxLevel pathtrace (e mantém os níveis antigos)', () => {
    for (const level of ['preview', 'high', 'capture', 'pathtrace']) {
      expect(validateRenderSettings(comIdle(level)), level).toEqual([]);
    }
  });

  it('recusa nível fora do enum com o campo exato', () => {
    const issues = validateRenderSettings(comIdle('path'));
    expect(issues.map((issue) => [issue.code, issue.field])).toEqual([
      ['invalid_settings', 'quality.idleRefinement.maxLevel'],
    ]);
  });
});

describe('R01/C — viewport.rect', () => {
  it('valida o retângulo e recusa valores não finitos/negativos', () => {
    expect(validateViewportRect({ x: 0, y: 64.5, width: 1280, height: 720, scale: 1.5, visible: true })).toEqual([]);
    expect(validateViewportRect({ x: 0, y: 0, width: -1, height: 720, scale: 1, visible: true }).map((i) => i.field)).toEqual([
      'viewport.rect.width',
    ]);
    expect(validateViewportRect({ x: 0, y: 0, width: 1280, height: 720, scale: 0, visible: true }).map((i) => i.field)).toEqual([
      'viewport.rect.scale',
    ]);
    expect(validateViewportRect({ x: 0, y: 0, width: 1280, height: 720, scale: 1, visible: 'sim' }).map((i) => i.field)).toEqual([
      'viewport.rect.visible',
    ]);
  });

  it('decodifica e reencoda sem perder campos', () => {
    const frame = JSON.stringify({ t: 'viewport.rect', seq: 3, x: 10, y: 20, width: 1280, height: 720, scale: 1.25, visible: false });
    const message = decodeOk(frame);
    expect(validateMessageShape('viewport.rect', message as unknown as Record<string, unknown>)).toEqual([]);
    expect(JSON.parse(encodeRenderFrame(message))).toEqual(JSON.parse(frame));
  });
});

describe('R01/C — scene.delta v2 (upserts/removes)', () => {
  it('valida a forma nova e mantém a 1.2 (delta.ops)', () => {
    expect(validateSceneDelta({ sceneRevision: 7, upserts: [{ id: 'parede-1', kind: 'wall' }], removes: ['parede-2'] })).toEqual([]);
    expect(validateSceneDelta({ sceneRevision: 7, upserts: [], removes: ['parede-2'] })).toEqual([]);
    expect(validateSceneDelta({ delta: { baseRevision: 7, revision: 8, ops: [{ op: 'entity.remove', id: 'parede-2' }] } })).toEqual([]);
    expect(validateSceneDelta({ sceneRevision: 7, upserts: [], removes: [] }).map((i) => i.field)).toEqual(['scene.delta']);
  });

  it('decodifica e reencoda a forma v2 e ainda aceita a forma antiga', () => {
    const v2 = { t: 'scene.delta', seq: 4, sceneRevision: 7, upserts: [{ id: 'parede-1', kind: 'wall' }], removes: ['parede-2'] };
    const message = decodeOk(JSON.stringify(v2));
    expect(JSON.parse(encodeRenderFrame(message))).toEqual(v2);

    const legacy = { t: 'scene.delta', seq: 5, delta: { baseRevision: 7, revision: 8, ops: [{ op: 'entity.remove', id: 'parede-2' }] } };
    const decoded = decodeOk(JSON.stringify(legacy));
    expect((decoded as { delta?: unknown }).delta).toEqual(legacy.delta);
  });
});

describe('R01/C — render.state e render.stats', () => {
  it('valida estado do refino e recusa modo/samples inválidos', () => {
    expect(validateRenderState({ mode: 'refining', samples: 64, targetSamples: 256 })).toEqual([]);
    expect(validateRenderState({ mode: 'parado', samples: 0, targetSamples: 1 }).map((i) => i.field)).toEqual(['render.state.mode']);
    expect(validateRenderState({ mode: 'converged', samples: 257, targetSamples: 256 }).map((i) => i.field)).toEqual([
      'render.state.samples',
    ]);
  });

  it('valida estatísticas com gpuMs numérico ou null', () => {
    expect(validateRenderStats({ fps: 59.94, frameMs: 16.7, gpuMs: 9.5, renderScale: 0.67, width: 1280, height: 720, level: 'alto', economy: 2 })).toEqual([]);
    expect(validateRenderStats({ fps: 30, frameMs: 33.3, gpuMs: null, renderScale: 0.5, width: 640, height: 360 })).toEqual([]);
    expect(validateRenderStats({ fps: -1, frameMs: 1, gpuMs: null, renderScale: 1, width: 1, height: 1 }).map((i) => i.field)).toEqual([
      'render.stats.fps',
    ]);
    expect(validateRenderStats({ fps: 60, frameMs: 16, gpuMs: null, renderScale: 1, width: 10, height: 10, economy: 4 }).map((i) => i.field)).toEqual([
      'render.stats.economy',
    ]);
    expect(validateRenderStats({ fps: 60, frameMs: 16, gpuMs: null, renderScale: 1, width: 10, height: 10, level: 'ultra' }).map((i) => i.field)).toEqual([
      'render.stats.level',
    ]);
  });

  it('decodifica e reencoda estado e estatísticas', () => {
    const state = { t: 'render.state', seq: 6, mode: 'converged', samples: 256, targetSamples: 256 };
    expect(JSON.parse(encodeRenderFrame(decodeOk(JSON.stringify(state))))).toEqual(state);

    const stats = { t: 'render.stats', seq: 7, fps: 59.94, frameMs: 16.7, gpuMs: null, renderScale: 0.67, width: 1280, height: 720, level: 'alto', economy: 1 };
    expect(JSON.parse(encodeRenderFrame(decodeOk(JSON.stringify(stats))))).toEqual(stats);

    const perf = { t: 'render.perf.set', seq: 8, level: 'basico', minScalePct: 60 };
    expect(JSON.parse(encodeRenderFrame(decodeOk(JSON.stringify(perf))))).toEqual(perf);
  });
});
