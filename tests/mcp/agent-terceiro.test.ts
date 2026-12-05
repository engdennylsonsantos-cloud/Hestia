/**
 * Plugin de terceiro contribuindo uma ação (docs/ia/PLANO.md §5.1, portão G6) contra o contrato e o bridge MOCK.
 *
 * Cobre três pontos do briefing e1:
 * 1. `com.exemplo:cotasNBR` — o NOME dourado do plano não cabe na gramática de ids do contrato (camelCase é
 *    recusado); fica registrado como LACUNA de documentação/nome, sem alterar `packages/action-api`. A forma
 *    conforme é `com.exemplo:cotas.nbr`, e é com ela que o cenário roda.
 * 2. Namespace obrigatório e não sobreposição: id sem ponto, pluginId sem domínio reverso e cópia de ação do
 *    host são recusados (`bad_id`/`duplicate`), e o host continua intacto.
 * 3. Consumo sem duplicar validação: a ação contribuída delega a `parede.criar` do MESMO registro (ids, schema
 *    e comandos vêm do host) e, pelo bridge, aparece em `schema` e roda em `action`/`apply` normalmente.
 */

import { describe, expect, it } from 'vitest';
import { createMockHost, mockActions } from '../../packages/action-api/src/mock.ts';
import { actionIdIssue, createActionRegistry, ownerOfAction, type ActionRegistry } from '../../packages/action-api/src/registry.ts';
import { ActionError, type ActionContext, type ActionDef, type JsonValue } from '../../packages/action-api/src/types.ts';
import { McpBridge } from '../../tools/hestia-mcp/src/bridge.ts';
import { MockTransport } from '../../tools/hestia-mcp/src/host.ts';
import { TOOL_NAMES, type ToolResult } from '../../tools/hestia-mcp/src/tools.ts';

/** Id conforme a gramática (§5.1): `<pluginId>:<id>` com `id` minúsculo pontuado. */
const ID_CONTRIBUIDA = 'com.exemplo:cotas.nbr';

async function chamar(bridge: McpBridge, name: string, args: Readonly<Record<string, unknown>> = {}): Promise<ToolResult> {
  const resposta = await bridge.handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } });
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

async function codigoDeRejeicao(promessa: Promise<unknown>): Promise<string> {
  try {
    await promessa;
    return 'nenhum';
  } catch (erro) {
    return erro instanceof ActionError ? erro.code : `outro: ${String(erro)}`;
  }
}

function registrarErro(registry: ActionRegistry, def: ActionDef): string {
  try {
    registry.register(def);
    return 'nenhum';
  } catch (erro) {
    return erro instanceof ActionError ? erro.code : `outro: ${String(erro)}`;
  }
}

function acaoBase(id: string): ActionDef {
  const def = mockActions().find((a) => a.id === id);
  if (!def) throw new Error(`ação base do mock ausente: ${id}`);
  return def;
}

function pontoDe(valor: JsonValue | undefined): { x: number; y: number } {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new ActionError('invalid_params', 'ponto ausente');
  }
  const { x, y } = valor as { readonly x?: JsonValue; readonly y?: JsonValue };
  if (typeof x !== 'number' || typeof y !== 'number') throw new ActionError('invalid_params', 'ponto sem x/y');
  return { x, y };
}

/**
 * Ação de suplemento: cotas NBR sobre um trecho de parede. NÃO reimplementa nada — chama `parede.criar` do
 * mesmo registro (regra §8.4: validação, ids e comandos são do host) e só acrescenta o resultado de leitura.
 */
function acaoCotasNbr(host: ActionRegistry): ActionDef {
  return {
    id: ID_CONTRIBUIDA,
    group: 'docs',
    title: { pt: 'Cota NBR 8196', en: 'NBR 8196 dimension' },
    description: {
      pt: 'Cria a parede pela ação do host e devolve o comprimento do trecho cotado.',
      en: 'Runs the host wall action and returns the dimensioned length.',
    },
    params: {
      type: 'object',
      properties: {
        a: { type: 'object' },
        b: { type: 'object' },
        offset: { type: 'number', minimum: 0.05, maximum: 10, default: 1 },
      },
      required: ['a', 'b'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    async run(ctx, params): Promise<{ commands?: readonly unknown[]; result?: JsonValue }> {
      const saida = await host.run('parede.criar', { a: params.a, b: params.b }, ctx);
      const a = pontoDe(params.a);
      const b = pontoDe(params.b);
      return {
        commands: saida.commands ?? [],
        result: {
          paredeId: (saida.result as { id: string }).id,
          comprimento: Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 1000) / 1000,
          offset: params.offset ?? 1,
          norma: 'NBR 8196',
        },
      };
    },
  };
}

function ctxDeTeste(): ActionContext {
  const host = createMockHost();
  const sessao = host.sessions.open({ name: 'terceiro', agent: 'teste' });
  return host.context(sessao.id);
}

describe('gramática de id e namespace (contrato)', () => {
  it('host e suplemento têm formas próprias; nomes fora da gramática são recusados', () => {
    expect(actionIdIssue('parede.criar')).toBeNull();
    expect(actionIdIssue(ID_CONTRIBUIDA)).toBeNull();
    expect(actionIdIssue('cotasNBR')).not.toBeNull(); // sem namespace e sem ponto
    expect(actionIdIssue('exemplo:cotas')).not.toBeNull(); // pluginId exige domínio reverso com ponto
    expect(actionIdIssue('com.exemplo:')).not.toBeNull();

    // LACUNA registrada: o nome dourado do plano/p1, `com.exemplo:cotasNBR`, NÃO cabe na gramática (camelCase
    // é recusado em `ID_ACAO`); o guia do autor (d1) deve fixar `com.exemplo:cotas.nbr` ou `com.exemplo:cotasnbr`.
    expect(actionIdIssue('com.exemplo:cotasNBR')).not.toBeNull();
  });

  it('ownerOfAction separa a origem da contribuição', () => {
    expect(ownerOfAction(ID_CONTRIBUIDA)).toBe('com.exemplo');
    expect(ownerOfAction('parede.criar')).toBeNull();
  });

  it('contribuição não sobrescreve ação do host nem entra sem namespace', () => {
    const registry = createActionRegistry(mockActions());
    const cloneDoHost: ActionDef = { ...acaoBase('parede.criar'), title: { pt: 'PAREDE CLONADA', en: 'CLONED WALL' } };
    expect(registrarErro(registry, cloneDoHost)).toBe('duplicate');
    expect(registrarErro(registry, { ...acaoBase('parede.criar'), id: 'cotasNBR' })).toBe('bad_id');
    expect(registrarErro(registry, { ...acaoBase('parede.criar'), id: 'exemplo:cotas' })).toBe('bad_id');
    expect(registrarErro(registry, acaoCotasNbr(registry))).toBe('nenhum');

    // O host continua sendo o do host: título e permissão originais.
    expect(registry.describe('parede.criar')?.title.pt).toBe('Criar parede');
    expect(registry.describe(ID_CONTRIBUIDA)).toMatchObject({ group: 'docs', permission: 'actions.docs', mutates: true });
  });
});

describe('ação contribuída consome o host sem duplicar validação', () => {
  it('delega a parede a `parede.criar` e devolve a cota como resultado', async () => {
    const registry = createActionRegistry(mockActions());
    registry.register(acaoCotasNbr(registry));
    const saida = await registry.run(ID_CONTRIBUIDA, { a: { x: 0, y: 0 }, b: { x: 4, y: 3 } }, ctxDeTeste());

    expect(saida.commands).toHaveLength(1);
    const comando = (saida.commands ?? [])[0] as { type: string; wall: { id: string; height: number } };
    expect(comando.type).toBe('addWall');
    expect(comando.wall.id).toMatch(/^w_\d+$/); // id veio do host (ctx.newId)
    expect(saida.result).toEqual({ paredeId: comando.wall.id, comprimento: 5, offset: 1, norma: 'NBR 8196' });
  });

  it('regras do host valem para a contribuição: parâmetros inválidos chegam como invalid_params', async () => {
    const registry = createActionRegistry(mockActions());
    registry.register(acaoCotasNbr(registry));
    const ctx = ctxDeTeste();
    // Coordenada fora da faixa aceita por `parede.criar` (o schema da contribuição é pass-through de objeto).
    expect(await codigoDeRejeicao(registry.run(ID_CONTRIBUIDA, { a: { x: 0, y: 0 }, b: { x: 1e9, y: 0 } }, ctx))).toBe(
      'invalid_params',
    );
    expect(await codigoDeRejeicao(registry.run(ID_CONTRIBUIDA, { a: { x: 0, y: 0 } }, ctx))).toBe('invalid_params');
    expect(await codigoDeRejeicao(registry.run(ID_CONTRIBUIDA, { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, extra: 1 }, ctx))).toBe(
      'invalid_params',
    );
    expect(await codigoDeRejeicao(registry.run('com.exemplo:naoExiste', {}, ctx))).toBe('not_found');
  });
});

describe('bridge MCP consome a ação contribuída (mock)', () => {
  async function bridgeComContribuicao(): Promise<{ bridge: McpBridge; host: ReturnType<typeof createMockHost> }> {
    const host = createMockHost();
    host.registry.register(acaoCotasNbr(host.registry));
    const bridge = new McpBridge(new MockTransport({ host }));
    await bridge.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    return { bridge, host };
  }

  it('schema mostra a contribuição ao lado das ações do host', async () => {
    const { bridge } = await bridgeComContribuicao();
    const catalogo = dados(await chamar(bridge, 'schema'));
    expect(catalogo.count).toBe(4);
    expect((catalogo.actions as { id: string }[]).map((a) => a.id)).toContain(ID_CONTRIBUIDA);
    expect(dados(await chamar(bridge, 'schema', { action: ID_CONTRIBUIDA }))).toMatchObject({
      group: 'docs',
      permission: 'actions.docs',
      mutates: true,
    });

    // LACUNA: não existe tool de registro no bridge — contribuição chega pelo host (`contributes.actions[]`, G6).
    expect(TOOL_NAMES).toHaveLength(10);
    expect(TOOL_NAMES.filter((nome) => /register|contrib/i.test(nome))).toEqual([]);
  });

  it('dryRun + apply de uma ação contribuída grava o lote do host com rev nova', async () => {
    const { bridge, host } = await bridgeComContribuicao();
    const ensaio = dados(
      await chamar(bridge, 'action', {
        id: ID_CONTRIBUIDA,
        params: { a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, offset: 0.5 },
      }),
    );
    expect(ensaio.dryRun).toBe(true);
    expect(ensaio.rehearsal).toMatchObject({ created: 1, errors: [] });
    const paredeId = (ensaio.result as { paredeId: string }).paredeId;
    expect((ensaio.diff as { touched: string[] }).touched).toEqual([paredeId]);

    const aplicado = dados(
      await chamar(bridge, 'apply', { proposalId: ensaio.proposalId as string, rev: ensaio.rev as number }),
    );
    expect(aplicado).toMatchObject({ actionId: ID_CONTRIBUIDA, applied: 1, rev: 2 });
    expect(host.project().elements[paredeId]).toBeDefined();
  });

  it('validação do host protege a contribuição também pelo bridge', async () => {
    const { bridge, host } = await bridgeComContribuicao();
    const ruim = await chamar(bridge, 'action', {
      id: ID_CONTRIBUIDA,
      params: { a: { x: 0, y: 0 }, b: { x: 1e9, y: 0 } },
    });
    expect(ruim.isError).toBe(true);
    expect(erroDe(ruim).code).toBe('invalid_params');
    expect(host.project().rev).toBe(1);
    expect(host.project().elements).toEqual({});
  });
});
