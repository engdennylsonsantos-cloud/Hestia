import { describe, expect, it } from 'vitest';
import { CAPTURE_LIMITS, normalizeCapture, type CaptureRequest } from './capture.ts';
import { ActionError } from './types.ts';

function erroDe(request: CaptureRequest): ActionError {
  try {
    normalizeCapture(request);
  } catch (e) {
    if (e instanceof ActionError) return e;
    throw e;
  }
  throw new Error('esperava ActionError');
}

const CAMERA = {
  eye: { x: 10, y: -4, z: 6 },
  target: { x: 0, y: 0, z: 1.5 },
  up: { x: 0, y: 0, z: 1 },
  fov: 45,
} as const;

describe('normalizeCapture: câmera e região (aditivo)', () => {
  it('sem parâmetros novos não inventa campos (comportamento de sempre)', () => {
    const n = normalizeCapture({ kind: 'plan', levelId: 'lv_0' });
    expect(n).toEqual({ kind: 'plan', width: 1600, height: 1200, levelId: 'lv_0' });
    expect('camera' in n).toBe(false);
    expect('bbox' in n).toBe(false);
  });

  it('aceita e normaliza a câmera 3D', () => {
    const n = normalizeCapture({ kind: '3d', camera: CAMERA });
    expect(n.camera).toEqual(CAMERA);
    // Cópia: normalizar não compartilha o objeto do pedido.
    expect(n.camera).not.toBe(CAMERA);
    expect(n.camera?.eye).not.toBe(CAMERA.eye);
  });

  it('aceita fov nos limites e sem fov/up', () => {
    expect(normalizeCapture({ kind: '3d', camera: { eye: { x: 1, y: 0, z: 0 }, target: CAMERA.target, fov: 10 } }).camera).toEqual({
      eye: { x: 1, y: 0, z: 0 },
      target: CAMERA.target,
      fov: 10,
    });
    expect(normalizeCapture({ kind: '3d', camera: { eye: { x: 1, y: 0, z: 0 }, target: CAMERA.target, fov: 120 } }).camera?.fov).toBe(120);
  });

  it('recusa câmera com vetor não finito, eye == target ou fov fora de 10..120', () => {
    const naoFinito = erroDe({ kind: '3d', camera: { eye: { x: Number.NaN, y: 0, z: 0 }, target: CAMERA.target } });
    expect(naoFinito.code).toBe('invalid_params');
    expect(naoFinito.message).toContain('camera.eye.x');

    const igual = erroDe({ kind: '3d', camera: { eye: { ...CAMERA.target }, target: { ...CAMERA.target } } });
    expect(igual.code).toBe('invalid_params');
    expect(igual.message).toContain('coincidir');

    for (const fov of [CAPTURE_LIMITS.minFov - 1, CAPTURE_LIMITS.maxFov + 1, Number.POSITIVE_INFINITY]) {
      const e = erroDe({ kind: '3d', camera: { eye: CAMERA.eye, target: CAMERA.target, fov } });
      expect(e.code).toBe('invalid_params');
      expect(e.message).toContain('fov');
    }
  });

  it('recusa câmera sem alvo (runtime)', () => {
    const e = erroDe({ kind: '3d', camera: { eye: CAMERA.eye } as unknown as CaptureRequest['camera'] });
    expect(e.code).toBe('invalid_params');
    expect(e.message).toContain('camera.target');
  });

  it('aceita e normaliza o bbox na planta', () => {
    const n = normalizeCapture({ kind: 'plan', levelId: 'lv_0', bbox: { min: { x: -2, y: 1 }, max: { x: 4, y: 5 } } });
    expect(n.bbox).toEqual({ min: { x: -2, y: 1 }, max: { x: 4, y: 5 } });
  });

  it('recusa bbox fora da planta (3D, corte e prancha)', () => {
    const bbox = { min: { x: 0, y: 0 }, max: { x: 2, y: 2 } };
    for (const request of [
      { kind: '3d', bbox },
      { kind: 'section', sectionId: 'sv_1', bbox },
      { kind: 'sheet', sheetId: 'sh_1', bbox },
    ] satisfies CaptureRequest[]) {
      const e = erroDe(request);
      expect(e.code).toBe('invalid_params');
      expect(e.message).toContain('bbox');
    }
  });

  it('recusa bbox sem área, invertido, não finito ou maior que o limite', () => {
    const casos: CaptureRequest['bbox'][] = [
      { min: { x: 2, y: 0 }, max: { x: 2, y: 2 } },
      { min: { x: 0, y: 3 }, max: { x: 2, y: 3 } },
      { min: { x: 4, y: 0 }, max: { x: 1, y: 2 } },
      { min: { x: Number.NaN, y: 0 }, max: { x: 1, y: 2 } },
      { min: { x: 0, y: 0 }, max: { x: CAPTURE_LIMITS.maxBBox + 1, y: 2 } },
    ];
    for (const bbox of casos) {
      const e = erroDe({ kind: 'plan', levelId: 'lv_0', bbox });
      expect(e.code).toBe('invalid_params');
      expect(e.message).toContain('bbox');
    }
  });

  it('aceita bbox grande dentro do limite', () => {
    const n = normalizeCapture({
      kind: 'plan',
      levelId: 'lv_0',
      bbox: { min: { x: 0, y: 0 }, max: { x: CAPTURE_LIMITS.maxBBox, y: 1 } },
    });
    expect(n.bbox?.max.x).toBe(CAPTURE_LIMITS.maxBBox);
  });
});
