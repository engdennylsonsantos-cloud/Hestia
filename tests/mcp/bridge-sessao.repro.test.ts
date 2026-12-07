/**
 * Reproduções da revisão do canal de IA (2026-12-05): consistência de `sessionId` e ciclo de vida da sessão do bridge.
 * Cada teste descreve o comportamento CORRETO e FALHA hoje.
 */
import { describe, expect, it, vi } from 'vitest';
import { McpBridge } from '../../tools/hestia-mcp/src/bridge.ts';
import { MockTransport, WsTransport } from '../../tools/hestia-mcp/src/host.ts';

const TOKEN = 'token-de-teste-com-32-caracteres!!';

function wsTransportEspiao(): { transport: WsTransport; pedidos: Array<{ method: string; params: Record<string, unknown> }> } {
  const transport = new WsTransport({ port: 0, token: TOKEN });
  const pedidos: Array<{ method: string; params: Record<string, unknown> }> = [];
  vi.spyOn(transport.server, 'start').mockResolvedValue(0);
  vi.spyOn(transport.server, 'request').mockImplementation(async (method, params = {}) => {
    pedidos.push({ method, params: { ...params } });
    return {};
  });
  return { transport, pedidos };
}

describe('REPRO bridge: sessionId em cursor/selection', () => {
  // host.ts:248 — setCursor ignora `_sessionId` e manda só o patch; o app (rpcHandlers.ts:87-101) exige
  // `sessionId` assim que há mais de uma sessão aberta (plugin, painel, sessão velha do bridge).
  it('cursor envia o sessionId da conexão', async () => {
    const { transport, pedidos } = wsTransportEspiao();
    await transport.setCursor('ses_7', { x: 1, y: 2 });
    const pedido = pedidos.find((p) => p.method === 'cursor');
    expect(pedido?.params.sessionId).toBe('ses_7');
  });

  // host.ts:253 — idem para a seleção.
  it('selection envia o sessionId da conexão', async () => {
    const { transport, pedidos } = wsTransportEspiao();
    await transport.setSelection('ses_7', ['w_1']);
    const pedido = pedidos.find((p) => p.method === 'selection');
    expect(pedido?.params.sessionId).toBe('ses_7');
  });
});

class MockContado extends MockTransport {
  abertas = 0;
  override async openSession(...args: Parameters<MockTransport['openSession']>): ReturnType<MockTransport['openSession']> {
    this.abertas += 1;
    return super.openSession(...args);
  }
}

describe('REPRO bridge: uma sessão por bridge', () => {
  // bridge.ts:118-131 — garantirConexao não serializa: initialize (MCP) e a 1ª ferramenta do chat, chegando juntos,
  // abrem DUAS sessões; a primeira fica órfã e passa a quebrar cursor/selection/query sem sessionId.
  it('initialize e ferramenta do chat concorrentes abrem uma única sessão', async () => {
    const transport = new MockContado();
    const bridge = new McpBridge(transport);
    const chat = bridge as unknown as { executarFerramentaDoChat(nome: string, args: unknown): Promise<unknown> };
    await Promise.all([
      bridge.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      chat.executarFerramentaDoChat('hestia_schema', {}),
    ]);
    expect(transport.abertas).toBe(1);
    await bridge.dispose();
  });

  // bridge.ts:65-69 / host.ts:227 — dispose() só esquece a conexão; ninguém chama closeSession, então a sessão
  // do agente continua aberta no host (no app real: sessões `ses_N` acumulam a cada reconexão do bridge).
  it('dispose fecha a sessão do agente no host', async () => {
    const transport = new MockContado();
    const bridge = new McpBridge(transport);
    await bridge.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(transport.host.sessions.list()).toHaveLength(1);
    await bridge.dispose();
    expect(transport.host.sessions.list()).toHaveLength(0);
  });
});

describe('bridge: app desconectado', () => {
  it('esquece a sessão e a próxima chamada abre outra no app que voltou', async () => {
    const transport = new MockContado();
    const bridge = new McpBridge(transport);
    await bridge.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(transport.abertas).toBe(1);
    bridge.appDesconectado();
    expect(bridge.initialized).toBe(false);
    await bridge.handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: {} });
    expect(transport.abertas).toBe(2);
    await bridge.dispose();
  });
});
