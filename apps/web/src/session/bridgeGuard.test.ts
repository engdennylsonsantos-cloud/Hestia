import { describe, expect, it, vi } from 'vitest';
import { ActionError } from '@hestia/action-api';
import { createBridgeGuard } from './bridgeGuard.ts';

function servicoFalso() {
  let n = 0;
  const chamadas: Array<{ method: string; params: Record<string, unknown> }> = [];
  const fechadas: string[] = [];
  return {
    chamadas,
    fechadas,
    service: {
      list: () => [],
      close: (id: string) => {
        fechadas.push(id);
      },
      rpc: vi.fn(async (method: string, params: Readonly<Record<string, unknown>> = {}) => {
        chamadas.push({ method, params: { ...params } });
        if (method === 'session.open') return { id: `ses_${++n}` };
        return { ok: true };
      }),
    },
  };
}

describe('guarda de permissões do bridge', () => {
  it('recusa método fora do contrato do agente', async () => {
    const { service } = servicoFalso();
    const g = createBridgeGuard(service);
    await expect(g.serve('chat.send', {})).rejects.toMatchObject({ code: 'forbidden' });
    await expect(g.serve('plugin.instalar', {})).rejects.toBeInstanceOf(ActionError);
  });

  it('só aceita sessões que o próprio bridge abriu e injeta a única quando falta sessionId', async () => {
    const { service, chamadas } = servicoFalso();
    const g = createBridgeGuard(service);
    await expect(g.serve('cursor', { x: 1 })).rejects.toMatchObject({ code: 'not_found' });
    await g.serve('session.open', { name: 'x', agent: 'a' });
    await g.serve('cursor', { x: 1 });
    expect(chamadas.at(-1)?.params.sessionId).toBe('ses_1');
    await expect(g.serve('apply', { sessionId: 'ses_plugin' })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(g.serve('session.close', { sessionId: 'ses_plugin' })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('descarta pluginId do pedido (não falsifica a auditoria de um suplemento)', async () => {
    const { service, chamadas } = servicoFalso();
    const g = createBridgeGuard(service);
    await g.serve('session.open', { name: 'x', pluginId: 'com.exemplo' });
    expect(chamadas[0]?.params.pluginId).toBeUndefined();
  });

  it('closeAll fecha só as sessões da conexão', async () => {
    const { service, fechadas } = servicoFalso();
    const g = createBridgeGuard(service);
    await g.serve('session.open', { name: 'a' });
    await g.serve('session.open', { name: 'b' });
    g.closeAll();
    g.closeAll();
    expect(fechadas).toEqual(['ses_1', 'ses_2']);
  });
});
