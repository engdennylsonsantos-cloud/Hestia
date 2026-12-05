import { describe as suite, expect, it, vi } from 'vitest';
import { ActionError } from '@hestia/action-api';
import {
  AGENT_PROTOCOL,
  agentUrl,
  createAgentClient,
  normalizeAgentToken,
  normalizeAgentUrl,
  pairingProofHex,
  parseAgentFrame,
  type AgentClient,
  type AgentClientState,
  type AgentMethodHandler,
  type AgentSocket,
} from './wsClient.ts';

const TOKEN = 'a'.repeat(32);
const NONCE = '0123456789abcdef0123456789abcdef';

interface Bancada {
  readonly client: AgentClient;
  readonly estados: AgentClientState[];
  readonly servidor: {
    receber(raw: unknown): void;
    recebidos(): Record<string, unknown>[];
    fechar(motivo?: string): void;
  };
  readonly criados: () => number;
  readonly fechado: () => boolean;
}

function bancada(opcoes: { token?: string; url?: string; serve?: AgentMethodHandler; timeoutMs?: number } = {}): Bancada {
  const quadros: string[] = [];
  const estados: AgentClientState[] = [];
  let aberto = true;
  let criados = 0;
  let socket: AgentSocket | null = null;
  const client = createAgentClient({
    token: opcoes.token ?? TOKEN,
    port: 7420,
    ...(opcoes.url ? { url: opcoes.url } : {}),
    timeoutMs: opcoes.timeoutMs ?? 500,
    serve: opcoes.serve ?? (async (method) => ({ ok: true, method })),
    onState: (estado) => estados.push(estado),
    criarSocket: () => {
      criados += 1;
      aberto = true;
      quadros.length = 0;
      const s: AgentSocket = {
        send: (dados) => quadros.push(dados),
        close: () => {
          aberto = false;
        },
        onopen: null,
        onmessage: null,
        onerror: null,
        onclose: null,
      };
      socket = s;
      queueMicrotask(() => {
        if (aberto) s.onopen?.();
      });
      return s;
    },
  });
  return {
    client,
    estados,
    servidor: {
      receber(raw) {
        if (!aberto) return;
        socket?.onmessage?.({ data: typeof raw === 'string' ? raw : JSON.stringify(raw) });
      },
      recebidos: () => quadros.map((q) => JSON.parse(q) as Record<string, unknown>),
      fechar(motivo = 'fim') {
        aberto = false;
        socket?.onclose?.({ code: 1000, reason: motivo });
      },
    },
    criados: () => criados,
    fechado: () => !aberto,
  };
}

async function parear(b: Bancada, concessao: Record<string, unknown> = { rpc: '1.2', connected: true }): Promise<void> {
  const pronto = b.client.connect();
  await vi.waitFor(() => expect(b.estados.at(-1)?.status).toBe('pairing'));
  b.servidor.receber({ protocol: AGENT_PROTOCOL, rpc: '1.2', serverNonce: NONCE });
  await vi.waitFor(() => expect(b.servidor.recebidos().some((f) => f.proof !== undefined)).toBe(true));
  b.servidor.receber(concessao);
  await pronto;
}

suite('parser do RPC 1.2', () => {
  it('lê o desafio, a concessão, o pedido, a resposta e o evento', () => {
    expect(parseAgentFrame(JSON.stringify({ protocol: AGENT_PROTOCOL, rpc: '1.2', serverNonce: NONCE }))).toEqual({
      kind: 'challenge',
      serverNonce: NONCE,
    });
    expect(parseAgentFrame(JSON.stringify({ rpc: '1.2', connected: true }))).toEqual({ kind: 'grant' });
    expect(parseAgentFrame(JSON.stringify({ rpc: '1.2', paired: true }))).toEqual({ kind: 'grant' });
    expect(parseAgentFrame(JSON.stringify({ rpc: '1.2', id: '7', method: 'session.list', params: {} }))).toEqual({
      kind: 'request',
      id: '7',
      method: 'session.list',
      params: {},
    });
    expect(parseAgentFrame(JSON.stringify({ rpc: '1.2', id: '7', result: null }))).toEqual({ kind: 'response', id: '7', result: null });
    expect(parseAgentFrame(JSON.stringify({ rpc: '1.2', id: '8', error: { code: 'forbidden', message: 'não' } }))).toEqual({
      kind: 'response',
      id: '8',
      error: { code: 'forbidden', message: 'não' },
    });
    expect(parseAgentFrame(JSON.stringify({ rpc: '1.2', event: 'session.changed', data: { id: 's1' } }))).toEqual({
      kind: 'event',
      event: 'session.changed',
      data: { id: 's1' },
    });
  });

  it('recusa protocolo, RPC, nonce, id e params inválidos', () => {
    const motivo = (raw: unknown): string => {
      const f = parseAgentFrame(raw);
      if (f.kind !== 'invalid') throw new Error(`esperava invalid, veio ${f.kind}`);
      return f.reason;
    };
    expect(motivo(JSON.stringify({ protocol: 'hestia-agent/9.9', rpc: '1.2', serverNonce: NONCE }))).toMatch(/protocolo/);
    expect(motivo(JSON.stringify({ rpc: '1.0', id: '1', method: 'x' }))).toMatch(/RPC/);
    expect(motivo(JSON.stringify({ protocol: AGENT_PROTOCOL, rpc: '1.2', serverNonce: 'curto' }))).toMatch(/serverNonce/);
    expect(motivo(JSON.stringify({ rpc: '1.2', method: 'x' }))).toMatch(/"id"/);
    expect(motivo(JSON.stringify({ rpc: '1.2', id: '1', method: 'x', params: [] }))).toMatch(/params/);
    expect(motivo('{"rpc"')).toMatch(/JSON/);
    expect(motivo(new Uint8Array([1, 2]))).toMatch(/não textual/);
    expect(motivo(JSON.stringify({ rpc: '1.2', nada: true }))).toMatch(/desconhecido/);
  });
});

suite('endereço e token', () => {
  it('aceita só loopback com porta explícita', () => {
    expect(normalizeAgentUrl('ws://127.0.0.1:7420/agent')).toBe('ws://127.0.0.1:7420/agent');
    expect(normalizeAgentUrl('ws://localhost:9000')).toBe('ws://localhost:9000/agent');
    expect(normalizeAgentUrl('ws://[::1]:9000/agent')).toBe('ws://[::1]:9000/agent');
    expect(() => normalizeAgentUrl('wss://127.0.0.1:7420/agent')).toThrow(/ws:\/\//);
    expect(() => normalizeAgentUrl('ws://192.168.0.10:7420/agent')).toThrow(/loopback/);
    expect(() => normalizeAgentUrl('ws://127.0.0.1/agent')).toThrow(/Porta/);
    expect(() => normalizeAgentUrl('ws://127.0.0.1:7420/outro')).toThrow(/Caminho/);
    expect(agentUrl()).toBe('ws://127.0.0.1:8791/agent');
    expect(() => agentUrl(80)).toThrow(/Porta/);
  });

  it('token de 16 a 256 caracteres, sem espaços', () => {
    expect(normalizeAgentToken('a'.repeat(16))).toHaveLength(16);
    expect(normalizeAgentToken(`  ${'a'.repeat(32)}  `)).toHaveLength(32);
    expect(normalizeAgentToken('a'.repeat(15))).toBeNull();
    expect(normalizeAgentToken(`${'a'.repeat(10)} ${'b'.repeat(10)}`)).toBeNull();
  });

  it('a prova é HMAC-SHA256 em hex da mesma conta do bridge', async () => {
    const prova = await pairingProofHex(TOKEN, NONCE, NONCE);
    expect(prova).toMatch(/^[0-9a-f]{64}$/);
    expect(await pairingProofHex(TOKEN, NONCE, NONCE)).toBe(prova);
    expect(await pairingProofHex(TOKEN, NONCE, 'f'.repeat(32))).not.toBe(prova);
  });
});

suite('pareamento 1.1', () => {
  it('manda nonce + prova e só fica pronto com a concessão', async () => {
    const b = bancada();
    await parear(b);
    expect(b.client.state.status).toBe('ready');
    expect(b.estados.map((e) => e.status)).toEqual(['connecting', 'pairing', 'ready']);
    const prova = b.servidor.recebidos().find((f) => f.proof !== undefined);
    expect(prova).toMatchObject({ rpc: '1.2' });
    expect(prova?.clientNonce).toMatch(/^[0-9a-f]{32}$/);
    expect(prova?.proof).toMatch(/^[0-9a-f]{64}$/);
  });

  it('aceita concessão com "paired" e atende pedido só depois do pareamento', async () => {
    const b = bancada();
    await parear(b, { rpc: '1.2', paired: true });
    b.servidor.receber({ rpc: '1.2', id: '9', method: 'session.info', params: { sessionId: 's1' } });
    await vi.waitFor(() => expect(b.servidor.recebidos().filter((f) => f.id === '9')).toHaveLength(1));
    expect(b.servidor.recebidos().find((f) => f.id === '9')).toEqual({
      rpc: '1.2',
      id: '9',
      result: { ok: true, method: 'session.info' },
    });
  });

  it('falha fechada: pedido antes do pareamento derruba a conexão', async () => {
    const b = bancada();
    const pronta = b.client.connect().catch((e: unknown) => e);
    await vi.waitFor(() => expect(b.estados.at(-1)?.status).toBe('pairing'));
    b.servidor.receber({ rpc: '1.2', id: '1', method: 'session.list' });
    expect(await pronta).toBeInstanceOf(Error);
    expect(b.estados.at(-1)?.status).toBe('error');
    expect(b.estados.at(-1)?.message).toMatch(/fora de ordem|antes do pareamento/);
    expect(b.fechado()).toBe(true);
  });

  it('token curto e endereço remoto são recusados com mensagem clara', async () => {
    const curto = bancada({ token: 'abc' });
    await expect(curto.client.connect()).rejects.toThrow(/Token 1.1 inválido/);
    expect(curto.client.state.status).toBe('error');
    expect(curto.criados()).toBe(0);

    const remoto = bancada({ url: 'ws://10.0.0.5:7420/agent' });
    await expect(remoto.client.connect()).rejects.toThrow(/loopback/);
    expect(remoto.client.state.status).toBe('error');
  });

  it('quadro inválido depois do pareamento fecha a conexão', async () => {
    const b = bancada();
    await parear(b);
    b.servidor.receber('isto não é JSON');
    expect(b.client.state.status).toBe('error');
    expect(b.fechado()).toBe(true);
  });
});

suite('RPC pedido/resposta', () => {
  it('mapeia ActionError para o código do contrato', async () => {
    const b = bancada({
      serve: async () => {
        throw new ActionError('forbidden', 'sem permissão');
      },
    });
    await parear(b);
    b.servidor.receber({ rpc: '1.2', id: 'e1', method: 'action.run' });
    await vi.waitFor(() => expect(b.servidor.recebidos().some((f) => f.id === 'e1')).toBe(true));
    expect(b.servidor.recebidos().find((f) => f.id === 'e1')).toEqual({
      rpc: '1.2',
      id: 'e1',
      error: { code: 'forbidden', message: 'sem permissão' },
    });
  });

  it('erro não previsto vira "internal"', async () => {
    const b = bancada({
      serve: async () => {
        throw new Error('explodiu');
      },
    });
    await parear(b);
    b.servidor.receber({ rpc: '1.2', id: 'e2', method: 'x' });
    await vi.waitFor(() => expect(b.servidor.recebidos().some((f) => f.id === 'e2')).toBe(true));
    expect(b.servidor.recebidos().find((f) => f.id === 'e2')).toMatchObject({ error: { code: 'internal', message: 'explodiu' } });
  });

  it('atende em ordem os pedidos seguidos', async () => {
    const ordem: string[] = [];
    const b = bancada({
      serve: async (method) => {
        ordem.push(method);
        return { method };
      },
    });
    await parear(b);
    b.servidor.receber({ rpc: '1.2', id: 'a', method: 'primeiro' });
    b.servidor.receber({ rpc: '1.2', id: 'b', method: 'segundo' });
    await vi.waitFor(() => expect(b.servidor.recebidos().filter((f) => f.id !== undefined).length).toBeGreaterThanOrEqual(2));
    expect(ordem).toEqual(['primeiro', 'segundo']);
    expect(b.servidor.recebidos().filter((f) => f.id !== undefined).map((f) => f.id)).toEqual(['a', 'b']);
  });
});

suite('eventos do bridge', () => {
  it('entrega chat.event aos assinantes, cancela e isola ouvinte com defeito', async () => {
    const b = bancada();
    await parear(b);
    const recebidos: Array<{ event: string; data: unknown }> = [];
    b.client.subscribe(() => {
      throw new Error('ouvinte quebrado');
    });
    const cancelar = b.client.subscribe((event, data) => recebidos.push({ event, data }));

    b.servidor.receber({ rpc: '1.2', event: 'chat.event', data: { type: 'delta', threadId: 't1', text: 'oi' } });
    expect(recebidos).toEqual([{ event: 'chat.event', data: { type: 'delta', threadId: 't1', text: 'oi' } }]);
    expect(b.client.state.status).toBe('ready');

    cancelar();
    b.servidor.receber({ rpc: '1.2', event: 'chat.event', data: { type: 'done', threadId: 't1' } });
    expect(recebidos).toHaveLength(1);
  });
});

suite('ciclo de vida', () => {
  it('sem reconexão automática: queda vira "closed" e conectar de novo é explícito', async () => {
    const b = bancada();
    await parear(b);
    b.servidor.fechar('caiu');
    await vi.waitFor(() => expect(b.client.state.status).toBe('closed'));
    expect(b.criados()).toBe(1);
    expect(b.estados.filter((e) => e.status === 'connecting')).toHaveLength(1);

    await parear(b);
    expect(b.client.state.status).toBe('ready');
    expect(b.criados()).toBe(2);
  });

  it('disconnect encerra e não aceita pedidos depois', async () => {
    const b = bancada();
    await parear(b);
    b.client.disconnect('teste');
    expect(b.client.state.status).toBe('closed');
    expect(b.fechado()).toBe(true);
    const depois = b.servidor.recebidos().length;
    b.servidor.receber({ rpc: '1.2', id: 'x', method: 'session.list' });
    expect(b.servidor.recebidos()).toHaveLength(depois);
  });

  it('request app → bridge exige pareamento', async () => {
    const b = bancada();
    await expect(b.client.request('session.list')).rejects.toThrow(/Sem pareamento/);
  });
});
