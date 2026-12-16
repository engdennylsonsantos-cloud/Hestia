/** Política do bridge: cartão por pedido, decisão por RPC e o pedido como um único grupo de desfazer. */
import { describe, expect, it } from 'vitest';
import type { ChatEvent } from '../../packages/action-api/src/chat.ts';
import { McpBridge } from '../../tools/hestia-mcp/src/bridge.ts';
import { PoliticaDeGravacao } from '../../tools/hestia-mcp/src/chatPolitica.ts';
import { MockTransport } from '../../tools/hestia-mcp/src/host.ts';

describe('PoliticaDeGravacao', () => {
  it('ligada: a primeira gravação pergunta; Aplicar libera o resto do pedido sem novo cartão', async () => {
    const p = new PoliticaDeGravacao();
    const eventos: ChatEvent[] = [];
    const ctx = p.contexto('t1', (e) => eventos.push(e), new AbortController().signal);
    const primeira = ctx.permitir({ title: 'parede.criar', summary: '4 comandos +4' });
    const cartao = eventos.find((e) => e.type === 'proposal');
    expect(cartao).toMatchObject({ type: 'proposal', title: 'parede.criar', summary: '4 comandos +4' });
    expect(p.decidir((cartao as { proposalId: string }).proposalId, true)).toBe(true);
    expect(await primeira).toBe(true);
    expect(await ctx.permitir({ title: 'piso.criar', summary: 'x' })).toBe(true);
    expect(eventos.filter((e) => e.type === 'proposal')).toHaveLength(1);
    ctx.aoAplicar();
    ctx.aoAplicar();
    expect(eventos.filter((e) => e.type === 'applied').map((e) => (e as { count: number }).count)).toEqual([1, 2]);
  });

  it('Descartar vale para o resto do pedido; decisão repetida/inexistente retorna false', async () => {
    const p = new PoliticaDeGravacao();
    const eventos: ChatEvent[] = [];
    const ctx = p.contexto('t1', (e) => eventos.push(e), new AbortController().signal);
    const espera = ctx.permitir({ title: 'a', summary: 'b' });
    const id = (eventos[0] as { proposalId: string }).proposalId;
    p.decidir(id, false);
    expect(await espera).toBe(false);
    expect(await ctx.permitir({ title: 'c', summary: 'd' })).toBe(false);
    expect(p.decidir(id, true)).toBe(false);
  });

  it('desligada grava direto, sem cartão; cada pedido tem o seu grupo', async () => {
    const p = new PoliticaDeGravacao();
    p.definirConfirmarAntes(false);
    const eventos: ChatEvent[] = [];
    const a = p.contexto('t1', (e) => eventos.push(e), new AbortController().signal);
    const b = p.contexto('t1', (e) => eventos.push(e), new AbortController().signal);
    expect(await a.permitir({ title: 'x', summary: 'y' })).toBe(true);
    expect(eventos).toEqual([]);
    expect(a.group).not.toBe(b.group);
  });

  it('cancelar o pedido (abort) conta como Descartar e limpa a pendência', async () => {
    const p = new PoliticaDeGravacao();
    const controller = new AbortController();
    const eventos: ChatEvent[] = [];
    const ctx = p.contexto('t1', (e) => eventos.push(e), controller.signal);
    const espera = ctx.permitir({ title: 'a', summary: 'b' });
    controller.abort();
    expect(await espera).toBe(false);
    expect(p.decidir((eventos[0] as { proposalId: string }).proposalId, true)).toBe(false);
  });
});

describe('RPC do chat: política, decisão e desfazer', () => {
  it('chat.policy liga/desliga e chat.info reflete; entradas inválidas viram invalid_params', async () => {
    const bridge = new McpBridge(new MockTransport());
    expect(await bridge.handleRpc('chat.info')).toMatchObject({ confirmBeforeApply: true });
    expect(await bridge.handleRpc('chat.policy', { confirmBeforeApply: false })).toMatchObject({ confirmBeforeApply: false });
    await expect(bridge.handleRpc('chat.policy', { confirmBeforeApply: 'sim' })).rejects.toMatchObject({ code: 'invalid_params' });
    await expect(bridge.handleRpc('chat.decide', { proposalId: 'x' })).rejects.toMatchObject({ code: 'invalid_params' });
    expect(await bridge.handleRpc('chat.decide', { proposalId: 'inexistente', apply: true })).toEqual({ decided: false });
    await bridge.dispose();
  });

  it('chat.undo recusa com resultado (nada para desfazer) em vez de erro de RPC', async () => {
    const bridge = new McpBridge(new MockTransport());
    const r = await bridge.handleRpc('chat.undo');
    expect(r).toMatchObject({ ok: false });
    await bridge.dispose();
  });
});
