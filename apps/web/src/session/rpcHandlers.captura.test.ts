import { describe, expect, it } from 'vitest';
import type { CaptureRequest, CaptureResult } from '@hestia/action-api';
import { createSessionService } from './host.ts';
import { createRpcHandlers, type ApplyStore, type RpcPorts } from './rpcHandlers.ts';

const PNG: CaptureResult = { kind: 'plan', mime: 'image/png', base64: 'iVBORw0KGgo=', width: 640, height: 480 };

function lojaFake(): ApplyStore {
  return {
    version: 0,
    canUndo: false,
    transaction: (_rotulo, fn) => fn(),
    exec: () => undefined,
    undo: () => undefined,
  };
}

describe('RPC capture repassa câmera e região', () => {
  it('forwarda camera (3D) e bbox (planta) ao port de captura', async () => {
    const recebidos: CaptureRequest[] = [];
    const portas: RpcPorts = {
      sessions: createSessionService(),
      list: () => [],
      describe: () => undefined,
      run: async () => ({ result: null }),
      capture: {
        capture: async (pedido) => {
          recebidos.push(pedido);
          return PNG;
        },
      },
      preview: () => ({ ok: true, commands: 0, created: 0, changed: 0, deleted: 0, errors: [], createdIds: [], changedIds: [], deletedIds: [], details: [] }),
      checkRev: () => 0,
      rev: () => 0,
      store: lojaFake(),
    };
    const capture = createRpcHandlers(portas)['capture'];
    expect(capture).toBeDefined();
    const camera = { eye: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 0 }, fov: 50 };
    const bbox = { min: { x: -1, y: -1 }, max: { x: 4, y: 3 } };

    await capture!({ kind: '3d', width: 640, height: 480, camera });
    await capture!({ kind: 'plan', levelId: 'lv_0', bbox });
    expect(recebidos[0]).toEqual({ kind: '3d', width: 640, height: 480, camera });
    expect(recebidos[1]).toEqual({ kind: 'plan', levelId: 'lv_0', bbox });
  });
});
