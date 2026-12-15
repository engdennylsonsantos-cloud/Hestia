import { describe, expect, it } from 'vitest';
import type { CaptureRequest } from '../capture.ts';
import { executeChatTool, type ChatToolPorts } from './tools.ts';

function portas(recebidos: CaptureRequest[]): ChatToolPorts {
  return {
    query: async () => undefined,
    listActions: async () => [],
    describeAction: async () => undefined,
    runAction: async () => ({ rev: 0, commands: [] }),
    apply: async () => ({ ok: true, applied: 0, rev: 0, rehearsal: { created: 0, changed: 0, deleted: 0, errors: [] } }),
    capture: async (request) => {
      recebidos.push(request);
      return { kind: request.kind, mime: 'image/png', base64: 'AA', width: request.width ?? 64, height: request.height ?? 64 };
    },
  };
}

describe('hestia_capture: câmera e região', () => {
  it('repassa camera (3D) e bbox (planta) normalizados', async () => {
    const recebidos: CaptureRequest[] = [];
    const camera = { eye: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 }, fov: 45 };
    const bbox = { min: { x: -1, y: -1 }, max: { x: 4, y: 3 } };
    await executeChatTool('hestia_capture', { kind: '3d', camera }, portas(recebidos));
    await executeChatTool('hestia_capture', { kind: 'plan', levelId: 'lv_0', bbox }, portas(recebidos));
    expect(recebidos[0]).toEqual({ kind: '3d', camera });
    expect(recebidos[1]).toEqual({ kind: 'plan', levelId: 'lv_0', bbox });
  });

  it('recusa câmera com eye == target', async () => {
    await expect(
      executeChatTool('hestia_capture', { kind: '3d', camera: { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } } }, portas([])),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });
});
