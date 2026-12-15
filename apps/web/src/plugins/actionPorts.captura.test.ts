import { describe, expect, it } from 'vitest';
import type { CaptureRequest } from '@hestia/action-api';
import { scriptActionPorts, type PluginActionDeps } from './actionPorts.ts';

describe('porta de captura do suplemento: câmera e região', () => {
  it('repassa camera e bbox ao host', async () => {
    const recebidos: CaptureRequest[] = [];
    const deps: PluginActionDeps = {
      actions: {
        list: () => [],
        describe: () => undefined,
        run: async () => ({ result: null }),
      },
      sessions: {
        open: () => { throw new Error('não usado'); },
        close: () => undefined,
        list: () => [],
        info: () => { throw new Error('não usado'); },
        setCursor: () => { throw new Error('não usado'); },
        setSelection: () => { throw new Error('não usado'); },
        pluginOf: () => null,
      },
      capture: {
        capture: async (pedido) => {
          recebidos.push(pedido);
          return { kind: pedido.kind, mime: 'image/png', base64: 'AA', width: 64, height: 64 };
        },
      },
    };
    const portas = scriptActionPorts(deps, 'com.exemplo.teste', ['view.capture']);
    const camera = { eye: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 }, fov: 45 };
    const bbox = { min: { x: 0, y: 0 }, max: { x: 2, y: 2 } };
    await portas.capture?.({ kind: '3d', camera });
    await portas.capture?.({ kind: 'plan', levelId: 'lv_0', bbox });
    expect(recebidos[0]).toEqual({ kind: '3d', camera });
    expect(recebidos[1]).toEqual({ kind: 'plan', levelId: 'lv_0', bbox });
  });
});
