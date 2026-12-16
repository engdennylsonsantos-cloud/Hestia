/**
 * Reproduções da revisão do canal de IA (2026-12-05): política do chat (prévia, desfazer, chave do provedor).
 * Cada teste descreve o comportamento CORRETO e FALHA hoje; ao corrigir o defeito, o teste passa.
 */
import { describe, expect, it } from 'vitest';
import { ChatService } from '../../tools/hestia-mcp/src/chat.ts';
import { CHAT_SYSTEM_PROMPT, CHAT_TOOLS, executeChatTool, type ChatToolPorts } from '../../tools/hestia-mcp/src/chatTools.ts';
import type { ApplyOptions } from '../../tools/hestia-mcp/src/host.ts';

function portasComEspia(): { portas: ChatToolPorts; applies: ApplyOptions[] } {
  const applies: ApplyOptions[] = [];
  const portas: ChatToolPorts = {
    query: async () => undefined,
    listActions: async () => [],
    describeAction: async () => undefined,
    runAction: async () => ({ rev: 7, commands: [{ type: 'addWall' }], result: { id: 'w_1' } }),
    apply: async (_id, _commands, options) => {
      applies.push(options);
      return { ok: true, applied: options.dryRun ? 0 : 1, rev: 8, rehearsal: { created: 1, changed: 0, deleted: 0, errors: [] } };
    },
    capture: async () => ({ kind: 'plan', mime: 'image/png', base64: 'AAAA', width: 64, height: 64 }),
  };
  return { portas, applies };
}

describe('REPRO chat: prévia e desfazer', () => {
  // chatTools.ts:55 — "Seja direto e NÃO ensaie: ... chame hestia_action com apply:true".
  it('o system prompt não manda o modelo pular o ensaio/prévia', () => {
    expect(CHAT_SYSTEM_PROMPT).not.toMatch(/n[ãa]o ensaie/i);
  });

  // chatTools.ts:261-279 — apply:true chama `portas.apply` direto, sem nenhum dryRun do mesmo lote antes.
  it('uma gravação do chat só acontece depois de um ensaio (dryRun) do mesmo lote', async () => {
    const { portas, applies } = portasComEspia();
    await executeChatTool('hestia_action', { id: 'parede.criar', params: {}, apply: true }, portas);
    const primeiraGravacao = applies.findIndex((o) => !o.dryRun);
    if (primeiraGravacao >= 0) {
      expect(applies.slice(0, primeiraGravacao).some((o) => o.dryRun === true)).toBe(true);
    }
  });

  // chatTools.ts:63-143 — só há query/schema/action/capture; o modelo não tem como desfazer o que aplicou
  // (uma sala = ~12 lotes aplicados, cada um um passo de desfazer, sem agrupamento por pedido).
  it('o chat tem uma ferramenta para desfazer o que ele mesmo aplicou', () => {
    const nomes = CHAT_TOOLS.map((t) => t.function.name);
    expect(nomes.some((n) => /undo|desfaz/i.test(n))).toBe(true);
  });
});

function sseVazio(): Response {
  const corpo = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
      c.close();
    },
  });
  return new Response(corpo, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

describe('REPRO chat: chave do provedor', () => {
  // chatConfig.ts:110 — `apiKey` ausente em chat.configure mantém a chave ANTERIOR mesmo com outra baseUrl,
  // e chat.ts:322 a envia como Bearer ao novo host.
  it('trocar a baseUrl sem informar chave não envia a chave antiga ao novo provedor', async () => {
    const cabecalhos: Array<Record<string, string>> = [];
    const servico = new ChatService({
      env: { HESTIA_CHAT_API_KEY: 'sk-chave-do-provedor-A', HESTIA_CHAT_MODEL: 'modelo-a' },
      fetch: async (_url, init) => {
        cabecalhos.push({ ...((init?.headers ?? {}) as Record<string, string>) });
        return sseVazio();
      },
    });
    servico.configure({ baseUrl: 'https://provedor-b.exemplo/v1', model: 'modelo-b' });
    await servico.send(
      { threadId: 't1', projectId: 'p1', messages: [{ id: 'm1', role: 'user', text: 'oi', at: 1 }] },
      () => undefined,
    );
    expect(cabecalhos).toHaveLength(1);
    expect(JSON.stringify(cabecalhos[0])).not.toContain('sk-chave-do-provedor-A');
  });
});
