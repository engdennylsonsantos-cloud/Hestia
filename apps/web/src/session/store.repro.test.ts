/**
 * Reproduções da revisão do canal de IA (2026-12-05): ciclo de vida das sessões do agente no app.
 * O teste descreve o comportamento CORRETO e FALHA hoje.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { sessions } from './host.ts';
import { connectAgent, disconnectAgent } from './store.ts';

const TOKEN = 'a'.repeat(32);
const NONCE = '0123456789abcdef0123456789abcdef';

/** WebSocket de teste: faz o pareamento 1.1 sozinho e deixa o teste "enviar" pedidos do bridge. */
class SocketFalso {
  static ultimo: SocketFalso | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: { code?: number; reason?: string }) => void) | null = null;
  readonly enviados: Array<Record<string, unknown>> = [];

  constructor(readonly url: string) {
    SocketFalso.ultimo = this;
    queueMicrotask(() => {
      this.onopen?.();
      this.entregar({ protocol: 'hestia-agent/1.1', rpc: '1.2', serverNonce: NONCE });
    });
  }

  entregar(quadro: unknown): void {
    this.onmessage?.({ data: JSON.stringify(quadro) });
  }

  send(dados: string): void {
    const quadro = JSON.parse(dados) as Record<string, unknown>;
    this.enviados.push(quadro);
    if (quadro.proof !== undefined) queueMicrotask(() => this.entregar({ rpc: '1.2', connected: true }));
  }

  close(): void {
    queueMicrotask(() => this.onclose?.({ code: 1000, reason: 'fim' }));
  }

  /** Simula a queda do bridge (processo morto/reiniciado). */
  cair(): void {
    this.onclose?.({ code: 1006, reason: 'bridge caiu' });
  }
}

afterEach(() => {
  disconnectAgent('fim do teste');
  vi.unstubAllGlobals();
  for (const s of sessions.list()) sessions.close(s.id);
});

// store.ts:102-124 / wsClient.ts:304-316 — quando o WS cai (bridge reiniciado, kill switch parcial, desconectar) as
// sessões abertas por ele continuam em `sessions`. Na reconexão o bridge abre OUTRA sessão e passam a existir duas:
// `cursor`/`selection` sem sessionId falham (rpcHandlers.ts:99-100) e o painel lista sessões-fantasma do agente.
it('queda da conexão com o bridge fecha as sessões de agente abertas por ela', async () => {
  vi.stubGlobal('WebSocket', SocketFalso);
  await connectAgent(8791, TOKEN);
  const socket = SocketFalso.ultimo;
  expect(socket).not.toBeNull();
  socket!.entregar({ rpc: '1.2', id: 'b1', method: 'session.open', params: { name: 'opencode', agent: 'opencode' } });
  await vi.waitFor(() => expect(sessions.list().filter((s) => s.agent !== null)).toHaveLength(1));

  socket!.cair();

  expect(sessions.list().filter((s) => s.agent !== null)).toHaveLength(0);
});
