/**
 * Cenário dourado "casa térrea" (docs/ia/PLANO.md §9, G5) contra o MOCK, pelo bridge MCP em processo.
 * Roteiro: initialize → session.info → schema → `nivel.criar` (dryRun + apply) → quatro `parede.criar`
 * (dryRun + apply, conferindo ids emitidos e contagem) → captura de planta e 3D (PNG 1×1 por assinatura)
 * → conflito de `rev` recusado → `undo` desfazendo os últimos lotes → resumo legível no relatório.
 *
 * O canal do app real (`window.__hestia.actions`/`session`) ainda não está ligado — isso é do e2e
 * (`tests/e2e/agent-casa.mjs`). Aqui o portão é o contrato + bridge, sem tocar em `tools/hestia-mcp/src`.
 */

import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { createMockHost, PNG_1X1 } from '../../packages/action-api/src/mock.ts';
import { McpBridge } from '../../tools/hestia-mcp/src/bridge.ts';
import { MockTransport } from '../../tools/hestia-mcp/src/host.ts';
import type { ToolContent, ToolResult } from '../../tools/hestia-mcp/src/tools.ts';

// Apoio: mesma forma do bridge.test.ts (arquivos de teste não importam auxiliares uns dos outros).
async function chamar(
  bridge: McpBridge,
  name: string,
  args: Readonly<Record<string, unknown>> = {},
): Promise<ToolResult> {
  const resposta = await bridge.handle({
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  if (!resposta || !('result' in resposta)) throw new Error(`falha JSON-RPC: ${JSON.stringify(resposta)}`);
  return resposta.result as ToolResult;
}

function dados(resultado: ToolResult): Record<string, unknown> {
  return (resultado.structuredContent ?? {}) as Record<string, unknown>;
}

function erroDe(resultado: ToolResult): { code: string; message: string } {
  const corpo = dados(resultado) as { error?: { code?: string; message?: string } };
  return { code: corpo.error?.code ?? '', message: corpo.error?.message ?? '' };
}

function imagem(resultado: ToolResult): { data: string; mimeType: string } {
  const item = resultado.content.find((c: ToolContent) => c.type === 'image');
  if (!item || item.type !== 'image') throw new Error('resposta sem imagem');
  return { data: item.data, mimeType: item.mimeType };
}

/** Assinatura PNG (89 50 4E 47 0D 0A 1A 0A) dos bytes decodificados do base64 da captura. */
const PNG_ASSINATURA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
function assinaturaPng(base64: string): number[] {
  return Array.from(Buffer.from(base64, 'base64').subarray(0, 8));
}

const RETANGULO: readonly { a: { x: number; y: number }; b: { x: number; y: number } }[] = [
  { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
  { a: { x: 4, y: 0 }, b: { x: 4, y: 3 } },
  { a: { x: 4, y: 3 }, b: { x: 0, y: 3 } },
  { a: { x: 0, y: 3 }, b: { x: 0, y: 0 } },
];

describe('cenário dourado casa térrea — bridge MCP sobre o mock', () => {
  const host = createMockHost();
  const transport = new MockTransport({ host });
  const bridge = new McpBridge(transport);

  const paredeIds: string[] = [];
  let lotesDesfeitos = 0;

  it('initialize → session.info → schema: sessão única, rev base e catálogo', async () => {
    const init = await bridge.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(init).toMatchObject({
      result: { protocolVersion: '2024-11-05', serverInfo: { name: 'hestia-mcp' } },
    });

    const info = dados(await chamar(bridge, 'session.info'));
    expect(info).toMatchObject({
      host: 'mock',
      rev: 1,
      elements: 0,
      actions: 3,
      capture: { kinds: ['plan', '3d', 'section', 'sheet'] },
    });
    expect((info.levels as { id: string }[]).map((l) => l.id)).toEqual(['lv_0', 'lv_1']);
    expect(host.sessions.list()).toHaveLength(1);

    const catalogo = dados(await chamar(bridge, 'schema'));
    expect((catalogo.actions as { id: string }[]).map((a) => a.id)).toEqual([
      'nivel.criar',
      'parede.criar',
      'projeto.resumo',
    ]);
    expect(dados(await chamar(bridge, 'schema', { action: 'nivel.criar' }))).toMatchObject({
      group: 'project',
      permission: 'actions.project',
      mutates: true,
    });
    expect(dados(await chamar(bridge, 'schema', { action: 'parede.criar' }))).toMatchObject({
      group: 'model',
      permission: 'actions.model',
      mutates: true,
    });
  });

  it('nivel.criar: dryRun ensaia sem gravar; apply grava um passo e sobe a rev', async () => {
    const ensaio = dados(
      await chamar(bridge, 'action', { id: 'nivel.criar', params: { name: 'Cobertura', elevation: 6 } }),
    );
    expect(ensaio.dryRun).toBe(true);
    expect(ensaio.proposalId).toMatch(/^prop_\d+_ses_\d+$/);
    expect(ensaio.rev).toBe(1);
    expect(ensaio.rehearsal).toMatchObject({ created: 0, changed: 1, deleted: 0, errors: [] });
    const nivelId = (ensaio.result as { id: string }).id;
    expect((ensaio.diff as { touched: string[] }).touched).toEqual([nivelId]);

    // dryRun não grava: o projeto permanece intacto.
    expect(host.project().rev).toBe(1);
    expect(host.project().levels).toHaveLength(2);

    const aplicado = dados(
      await chamar(bridge, 'apply', { proposalId: ensaio.proposalId as string, rev: ensaio.rev as number }),
    );
    expect(aplicado).toMatchObject({ actionId: 'nivel.criar', applied: 1, rev: 2, result: { id: nivelId } });
    const info = dados(await chamar(bridge, 'session.info'));
    expect((info.levels as { name: string }[]).map((l) => l.name)).toEqual(['Térreo', 'Pavimento 2', 'Cobertura']);
    expect(info.rev).toBe(2);
  });

  it('quatro paredes (dryRun + apply): ids emitidos pelo host e contagem conferidas', async () => {
    expect(host.project().rev).toBe(2);
    for (const seg of RETANGULO) {
      const ensaio = dados(
        await chamar(bridge, 'action', { id: 'parede.criar', params: { a: seg.a, b: seg.b, height: 2.8 } }),
      );
      expect(ensaio.dryRun).toBe(true);
      expect(ensaio.rehearsal).toMatchObject({ created: 1, changed: 0, deleted: 0, errors: [] });
      const id = (ensaio.result as { id: string }).id;
      expect(id).toMatch(/^w_\d+$/);
      expect((ensaio.diff as { touched: string[] }).touched).toEqual([id]);
      paredeIds.push(id);

      const aplicado = dados(
        await chamar(bridge, 'apply', { proposalId: ensaio.proposalId as string, rev: ensaio.rev as number }),
      );
      expect(aplicado).toMatchObject({ actionId: 'parede.criar', applied: 1, result: { id } });
    }

    expect(new Set(paredeIds).size).toBe(4);
    expect(Object.keys(host.project().elements).sort()).toEqual([...paredeIds].sort());
    expect(host.project().rev).toBe(6);
    expect(dados(await chamar(bridge, 'session.info'))).toMatchObject({ elements: 4, rev: 6 });

    // Geometria pedida chegou ao projeto: retângulo fechado, altura 2,8 m.
    const paredes = Object.values(host.project().elements) as {
      a: { x: number; y: number };
      b: { x: number; y: number };
      height: number;
    }[];
    expect(paredes.every((p) => p.height === 2.8)).toBe(true);
    expect(paredes.map((p) => `${p.a.x},${p.a.y}->${p.b.x},${p.b.y}`).sort()).toEqual(
      RETANGULO.map((s) => `${s.a.x},${s.a.y}->${s.b.x},${s.b.y}`).sort(),
    );
  });

  it('capture de planta e 3D: PNG 1×1 com assinatura e metadados do pedido', async () => {
    const planta = await chamar(bridge, 'capture', { kind: 'plan', levelId: 'lv_0', width: 800, height: 600 });
    const pngPlanta = imagem(planta);
    expect(pngPlanta.mimeType).toBe('image/png');
    expect(pngPlanta.data).toBe(PNG_1X1);
    expect(assinaturaPng(pngPlanta.data)).toEqual(PNG_ASSINATURA);
    expect(dados(planta)).toMatchObject({ kind: 'plan', mime: 'image/png', width: 800, height: 600 });

    const vista3d = await chamar(bridge, 'capture', { kind: '3d' });
    expect(assinaturaPng(imagem(vista3d).data)).toEqual(PNG_ASSINATURA);
    expect(dados(vista3d)).toMatchObject({ kind: '3d', width: 1600, height: 1200 });

    // Planta sem nível continua recusada: a fonte da vista é regra do contrato, não do bridge.
    const semNivel = await chamar(bridge, 'capture', { kind: 'plan' });
    expect(semNivel.isError).toBe(true);
    expect(erroDe(semNivel).code).toBe('invalid_params');
  });

  it('conflito de rev: apply com revisão vencida é recusado e não grava', async () => {
    const revBase = host.project().rev; // 6
    const ensaio = dados(
      await chamar(bridge, 'action', {
        id: 'parede.criar',
        params: { a: { x: -1, y: -1 }, b: { x: 5, y: -1 } },
      }),
    );
    const idRecusada = (ensaio.result as { id: string }).id;

    // Outro lote avança o projeto primeiro (escrita direta pelo mutate).
    const direto = dados(
      await chamar(bridge, 'mutate', { commands: [{ type: 'addWall', wall: { id: 'w_extra_direto' } }], dryRun: false }),
    );
    expect(direto).toMatchObject({ applied: 1, rev: 7 });

    const conflito = await chamar(bridge, 'apply', { proposalId: ensaio.proposalId as string, rev: revBase });
    expect(conflito.isError).toBe(true);
    expect(erroDe(conflito).code).toBe('conflict');
    expect(erroDe(conflito).message).toContain('vencida');
    expect(host.project().elements[idRecusada]).toBeUndefined();
    expect(host.project().rev).toBe(7);
  });

  it('undo desfaz os últimos lotes na ordem e devolve as contagens', async () => {
    const primeiro = dados(await chamar(bridge, 'undo'));
    expect(primeiro).toMatchObject({ undone: true, rev: 6 });
    expect(host.project().elements.w_extra_direto).toBeUndefined();
    lotesDesfeitos += 1;

    const segundo = dados(await chamar(bridge, 'undo'));
    expect(segundo).toMatchObject({ undone: true, rev: 5 });
    expect(host.project().elements[paredeIds[3] ?? '']).toBeUndefined();
    expect(Object.keys(host.project().elements).sort()).toEqual([paredeIds[0], paredeIds[1], paredeIds[2]].sort());
    lotesDesfeitos += 1;

    // O nível continuou gravado: o undo só tirou os dois lotes do topo da pilha (D7).
    expect(dados(await chamar(bridge, 'session.info'))).toMatchObject({ rev: 5, elements: 3 });
  });

  it('resumo legível do cenário (para o relatório da frente e1)', async () => {
    const info = dados(await chamar(bridge, 'session.info'));
    const levels = (info.levels as { name: string }[]).map((l) => l.name);
    const restantes = Object.keys(host.project().elements).sort();
    const resumo =
      `casa térrea no mock: ${levels.length} níveis (${levels.join(', ')}); ` +
      `4 paredes criadas por dryRun+apply, ${restantes.length} após undo (${restantes.join(', ')}); ` +
      `rev final ${info.rev}; undo desfez ${lotesDesfeitos} lotes do topo; ` +
      `apply com rev vencida recusado (conflict, nada gravado); ` +
      `capturas plan 800×600 e 3d 1600×1200 conferidas pela assinatura PNG.`;
    expect(resumo).toContain('3 níveis (Térreo, Pavimento 2, Cobertura)');
    expect(resumo).toContain('4 paredes criadas por dryRun+apply, 3 após undo');
    expect(resumo).toContain('rev final 5');
    expect(resumo).toContain('undo desfez 2 lotes');
    expect(resumo).toContain('conflict');
    if (process.env['CASA_LOG']) console.log(`[e1 casa] ${resumo}`);
  });
});
