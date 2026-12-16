/** O bridge lembra os ids que a IA criou e os repõe no prompt do sistema nos pedidos seguintes. */
import { describe, expect, it } from 'vitest';
import { ChatService } from '../../tools/hestia-mcp/src/chat.ts';

const sse = (...quadros: unknown[]): Response =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const q of quadros) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(q)}\n\n`));
        c.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );

const pedido = (texto: string, n = 1) => ({
  threadId: 't1',
  projectId: 'p1',
  messages: Array.from({ length: n }, (_, i) => ({ id: `m${i}`, role: 'user' as const, text: i === n - 1 ? texto : 'antes', at: i })),
});

describe('memória dos ids criados pela IA', () => {
  it('repõe os ids de ações aplicadas no sistema do pedido seguinte e esquece numa conversa nova', async () => {
    const corpos: Array<{ messages: Array<{ role: string; content: unknown }> }> = [];
    let chamada = 0;
    const servico = new ChatService({
      env: { HESTIA_CHAT_API_KEY: 'k', HESTIA_CHAT_MODEL: 'm' },
      executeTool: async (nome) => {
        if (nome === 'hestia_action') {
          return { detail: 'aplicado', result: { id: 'parede.criar', applied: true, result: { id: 'w_9' } } };
        }
        return { detail: 'x', result: {} };
      },
      fetch: async (_url, init) => {
        corpos.push(JSON.parse(String(init?.body)));
        chamada += 1;
        if (chamada === 1) {
          return sse({
            choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'hestia_action', arguments: '{"id":"parede.criar","apply":true}' } }] } }],
          });
        }
        return sse({ choices: [{ delta: { content: 'ok' } }] });
      },
    });
    await servico.send(pedido('crie uma parede', 1), () => undefined);
    await servico.send(pedido('agora ponha uma porta nela', 3), () => undefined);
    const terceiro = corpos[2]?.messages[0];
    expect(terceiro?.role).toBe('system');
    expect(String(terceiro?.content)).toContain('parede.criar: w_9');

    await servico.send(pedido('outro assunto', 1), () => undefined);
    expect(String(corpos[3]?.messages[0]?.content)).not.toContain('w_9');
  });

  it('ensaio e erro não entram na memória', async () => {
    const corpos: Array<{ messages: Array<{ role: string; content: unknown }> }> = [];
    let chamada = 0;
    const servico = new ChatService({
      env: { HESTIA_CHAT_API_KEY: 'k', HESTIA_CHAT_MODEL: 'm' },
      executeTool: async () => ({ detail: 'ensaio', result: { id: 'parede.criar', applied: false, dryRun: true, result: { id: 'w_1' } } }),
      fetch: async (_url, init) => {
        corpos.push(JSON.parse(String(init?.body)));
        chamada += 1;
        return chamada === 1
          ? sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'hestia_action', arguments: '{"id":"parede.criar"}' } }] } }] })
          : sse({ choices: [{ delta: { content: 'ok' } }] });
      },
    });
    await servico.send(pedido('teste', 1), () => undefined);
    await servico.send(pedido('de novo', 3), () => undefined);
    expect(String(corpos[2]?.messages[0]?.content)).not.toContain('w_1');
  });
});
