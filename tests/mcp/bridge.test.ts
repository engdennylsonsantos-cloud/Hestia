import { describe, expect, it, vi } from 'vitest';
import { createMockHost, PNG_1X1 } from '../../packages/action-api/src/mock.ts';
import { McpBridge } from '../../tools/hestia-mcp/src/bridge.ts';
import { MockTransport, type HostTransport } from '../../tools/hestia-mcp/src/host.ts';
import { TOOL_NAMES, type ToolContent, type ToolResult } from '../../tools/hestia-mcp/src/tools.ts';

const TOOLS_DO_CONTRATO = [
  'session.info',
  'schema',
  'query',
  'action',
  'apply',
  'mutate',
  'capture',
  'selection',
  'cursor',
  'undo',
];

async function inicializar(bridge: McpBridge): Promise<void> {
  const resposta = await bridge.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  expect(resposta).toMatchObject({ jsonrpc: '2.0', id: 1 });
}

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

async function novoBridge(
  options: { readonly host?: ReturnType<typeof createMockHost> } = {},
): Promise<{ bridge: McpBridge; transport: MockTransport }> {
  const transport = new MockTransport(options.host ? { host: options.host } : {});
  const bridge = new McpBridge(transport);
  await inicializar(bridge);
  return { bridge, transport };
}

function sessaoUnica(transport: HostTransport): { id: string } {
  if (!(transport instanceof MockTransport)) throw new Error('teste espera MockTransport');
  const sessoes = transport.host.sessions.list();
  expect(sessoes).toHaveLength(1);
  const primeira = sessoes[0];
  if (!primeira) throw new Error('sem sessão');
  return primeira;
}

describe('JSON-RPC e catálogo', () => {
  it('initialize negocia 2024-11-05, abre UMA sessão e ignora initialized', async () => {
    const transport = new MockTransport();
    const bridge = new McpBridge(transport);
    const resposta = await bridge.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'teste', version: '0' } },
    });
    expect(resposta).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'hestia-mcp' },
      },
    });
    expect(await bridge.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    await inicializar(bridge);
    expect(transport.host.sessions.list()).toHaveLength(1);
    expect(bridge.initialized).toBe(true);
    expect(bridge.kind).toBe('mock');
  });

  it('ping responde vazio e método desconhecido é -32601', async () => {
    const { bridge } = await novoBridge();
    expect(await bridge.handle({ jsonrpc: '2.0', id: 2, method: 'ping' })).toEqual({
      jsonrpc: '2.0',
      id: 2,
      result: {},
    });
    expect(await bridge.handle({ jsonrpc: '2.0', id: 3, method: 'nao/existe' })).toMatchObject({
      error: { code: -32601 },
    });
  });

  it('tools/list expõe exatamente as 10 tools do contrato, com JSON Schema', async () => {
    const { bridge } = await novoBridge();
    const resposta = await bridge.handle({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
    const lista = (resposta as { result: { tools: { name: string; inputSchema: { type?: string } }[] } }).result;
    expect(lista.tools.map((t) => t.name)).toEqual(TOOL_NAMES);
    expect(lista.tools.map((t) => t.name)).toEqual(TOOLS_DO_CONTRATO);
    expect(lista.tools).toHaveLength(10);
    for (const tool of lista.tools) expect(tool.inputSchema.type).toBe('object');
  });

  it('recusa tool desconhecida, argumentos inválidos e uso antes do initialize', async () => {
    const { bridge } = await novoBridge();
    const desconhecida = await bridge.handle({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'nao.existe', arguments: {} },
    });
    expect(desconhecida).toMatchObject({ error: { code: -32602 } });
    const invalidos = await bridge.handle({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'action', arguments: {} },
    });
    expect(invalidos).toMatchObject({ error: { code: -32602 } });

    const cru = new McpBridge(new MockTransport());
    const cedo = await cru.handle({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'session.info', arguments: {} },
    });
    expect(cedo).toMatchObject({ error: { code: -32002 } });
  });
});

describe('session.info, schema e query', () => {
  it('session.info devolve a sessão aberta, rev, níveis e catálogo', async () => {
    const { bridge } = await novoBridge();
    const info = dados(await chamar(bridge, 'session.info'));
    expect(info).toMatchObject({
      host: 'mock',
      rev: 1,
      elements: 0,
      actions: 3,
      capture: { kinds: ['plan', '3d', 'section', 'sheet'] },
    });
    expect((info.session as { id: string }).id).toMatch(/^ses_/);
    expect((info.levels as { id: string }[]).map((l) => l.id)).toEqual(['lv_0', 'lv_1']);
  });

  it('schema lista o catálogo e descreve uma ação', async () => {
    const { bridge } = await novoBridge();
    const catalogo = dados(await chamar(bridge, 'schema'));
    expect(catalogo.count).toBe(3);
    expect((catalogo.actions as { id: string }[]).map((a) => a.id)).toEqual([
      'nivel.criar',
      'parede.criar',
      'projeto.resumo',
    ]);
    const acao = dados(await chamar(bridge, 'schema', { action: 'nivel.criar' }));
    expect(acao).toMatchObject({ id: 'nivel.criar', group: 'project', permission: 'actions.project', mutates: true });
    const ausente = await chamar(bridge, 'schema', { action: 'nao.existe' });
    expect(ausente.isError).toBe(true);
    expect(erroDe(ausente).code).toBe('not_found');
  });

  it('query lê projeto.resumo (níveis e contagem) sem mutar', async () => {
    const { bridge, transport } = await novoBridge();
    const resumo = dados(await chamar(bridge, 'query'));
    expect(resumo.kind).toBe('projeto.resumo');
    expect(resumo.rev).toBe(1);
    expect(resumo.summary).toMatchObject({ rev: 1, elements: 0 });
    expect((resumo.summary as { levels: unknown[] }).levels).toHaveLength(2);
    expect(transport.host.project().rev).toBe(1);
  });
});

describe('escrita: action dryRun → apply', () => {
  it('action dryRun ensaia, não muda rev e devolve proposalId com diff', async () => {
    const { bridge, transport } = await novoBridge();
    const ensaio = await chamar(bridge, 'action', {
      id: 'nivel.criar',
      params: { name: 'Cobertura', elevation: 6 },
    });
    const corpo = dados(ensaio);
    expect(corpo.dryRun).toBe(true);
    expect(corpo.proposalId).toMatch(/^prop_\d+_ses_\d+$/);
    expect(corpo.rev).toBe(1);
    expect(corpo.rehearsal).toMatchObject({ created: 0, changed: 1, deleted: 0, errors: [] });
    expect(corpo.diff).toMatchObject({ commands: 1, changed: 1, created: 0 });
    expect((corpo.diff as { touched: string[] }).touched).toEqual(['lv_2']);
    expect(transport.host.project().rev).toBe(1);
    expect(transport.host.project().levels).toHaveLength(2);
  });

  it('apply aplica o lote ensaiado em um passo e invalida a proposta', async () => {
    const { bridge, transport } = await novoBridge();
    const ensaio = dados(
      await chamar(bridge, 'action', { id: 'nivel.criar', params: { name: 'Cobertura', elevation: 6 } }),
    );
    const proposta = ensaio.proposalId as string;
    const aplicado = dados(await chamar(bridge, 'apply', { proposalId: proposta, rev: 1 }));
    expect(aplicado).toMatchObject({ proposalId: proposta, actionId: 'nivel.criar', applied: 1, rev: 2 });
    expect(transport.host.project().levels.map((l) => l.name)).toEqual(['Térreo', 'Pavimento 2', 'Cobertura']);
    expect(transport.host.project().rev).toBe(2);

    const repetido = await chamar(bridge, 'apply', { proposalId: proposta, rev: 2 });
    expect(repetido.isError).toBe(true);
    expect(erroDe(repetido).code).toBe('not_found');
  });

  it('apply recusa conflito de rev e proposta de outro bridge', async () => {
    const { bridge, transport } = await novoBridge();
    const ensaio = dados(
      await chamar(bridge, 'action', { id: 'nivel.criar', params: { name: 'Cobertura', elevation: 6 } }),
    );
    const proposta = ensaio.proposalId as string;
    const direto = await chamar(bridge, 'mutate', {
      commands: [{ type: 'addWall', wall: { id: 'w_direto' } }],
      dryRun: false,
    });
    expect(dados(direto)).toMatchObject({ applied: 1, rev: 2 });

    const conflito = await chamar(bridge, 'apply', { proposalId: proposta, rev: 1 });
    expect(conflito.isError).toBe(true);
    expect(erroDe(conflito).code).toBe('conflict');
    expect(transport.host.project().rev).toBe(2);

    const outro = await novoBridge({ host: transport.host });
    const ensaioB = dados(
      await chamar(outro.bridge, 'action', { id: 'nivel.criar', params: { name: 'Ático', elevation: 9 } }),
    );
    const alheia = await chamar(bridge, 'apply', { proposalId: ensaioB.proposalId as string, rev: ensaioB.rev as number });
    expect(alheia.isError).toBe(true);
    expect(erroDe(alheia).code).toBe('not_found');
  });

  it('action com dryRun false aplica na hora e devolve rev novo', async () => {
    const { bridge } = await novoBridge();
    const aplicado = dados(
      await chamar(bridge, 'action', {
        id: 'parede.criar',
        params: { a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 2.8 },
        dryRun: false,
      }),
    );
    expect(aplicado).toMatchObject({ dryRun: false, applied: 1, rev: 2, result: { id: 'w_1' } });
  });

  it('action de consulta devolve result sem proposta e sem rev nova', async () => {
    const { bridge, transport } = await novoBridge();
    const consulta = dados(await chamar(bridge, 'action', { id: 'projeto.resumo' }));
    expect(consulta).toMatchObject({ id: 'projeto.resumo', applied: false, rev: 1 });
    expect(consulta.proposalId).toBeUndefined();
    expect(transport.host.project().rev).toBe(1);
  });
});

describe('mutate', () => {
  it('dryRun é o padrão e apply usa a proposta do mutate', async () => {
    const { bridge, transport } = await novoBridge();
    const ensaio = dados(
      await chamar(bridge, 'mutate', { commands: [{ type: 'addWall', wall: { id: 'w_mut' } }] }),
    );
    expect(ensaio.dryRun).toBe(true);
    expect(ensaio.rev).toBe(1);
    expect(ensaio.proposalId).toMatch(/^prop_/);
    expect(transport.host.project().elements.w_mut).toBeUndefined();

    const aplicado = dados(
      await chamar(bridge, 'apply', { proposalId: ensaio.proposalId as string, rev: 1 }),
    );
    expect(aplicado).toMatchObject({ actionId: 'mutate', applied: 1, rev: 2 });
    expect(transport.host.project().elements.w_mut).toEqual({ id: 'w_mut' });
  });

  it('respeita rev explícita e recusa revisão vencida', async () => {
    const { bridge, transport } = await novoBridge();
    const aplicado = dados(
      await chamar(bridge, 'mutate', {
        commands: [{ type: 'addWall', wall: { id: 'w_ok' } }],
        dryRun: false,
        rev: 1,
      }),
    );
    expect(aplicado).toMatchObject({ applied: 1, rev: 2 });
    const vencida = await chamar(bridge, 'mutate', {
      commands: [{ type: 'addWall', wall: { id: 'w_tarde' } }],
      dryRun: false,
      rev: 1,
    });
    expect(vencida.isError).toBe(true);
    expect(erroDe(vencida).code).toBe('conflict');
    expect(transport.host.project().elements.w_tarde).toBeUndefined();
  });

  it('lote inválido volta como erro de parâmetros', async () => {
    const { bridge } = await novoBridge();
    const ruim = await chamar(bridge, 'mutate', { commands: [{ semTipo: true }] });
    expect(ruim.isError).toBe(true);
    expect(erroDe(ruim).code).toBe('invalid_params');
  });
});

describe('capture, selection e cursor', () => {
  it('capture devolve PNG em base64 e metadados', async () => {
    const { bridge } = await novoBridge();
    const resultado = await chamar(bridge, 'capture', {
      kind: 'plan',
      levelId: 'lv_0',
      width: 640,
      height: 480,
    });
    const png = imagem(resultado);
    expect(png.mimeType).toBe('image/png');
    expect(png.data).toBe(PNG_1X1);
    expect(dados(resultado)).toMatchObject({ kind: 'plan', mime: 'image/png', width: 640, height: 480 });
  });

  it('capture sem fonte da vista falha como invalid_params', async () => {
    const { bridge } = await novoBridge();
    const semNivel = await chamar(bridge, 'capture', { kind: 'plan' });
    expect(semNivel.isError).toBe(true);
    expect(erroDe(semNivel).message).toContain('levelId');
  });

  it('capture repassa câmera (3D) e bbox (planta) ao contrato', async () => {
    const { bridge, transport } = await novoBridge();
    const espiao = vi.spyOn(transport.host.capture, 'capture');
    const camera = {
      eye: { x: 8, y: -6, z: 5 },
      target: { x: 1, y: 1, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      fov: 50,
    };
    const bbox = { min: { x: -1, y: -1 }, max: { x: 5, y: 3 } };

    const vista = await chamar(bridge, 'capture', { kind: '3d', camera });
    expect(vista.isError).toBeUndefined();
    expect(espiao).toHaveBeenLastCalledWith({ kind: '3d', camera });

    const planta = await chamar(bridge, 'capture', { kind: 'plan', levelId: 'lv_0', bbox });
    expect(planta.isError).toBeUndefined();
    expect(espiao).toHaveBeenLastCalledWith({ kind: 'plan', levelId: 'lv_0', bbox });

    // O bridge não filtra: bbox fora da planta chega ao contrato e é recusado lá.
    const invalido = await chamar(bridge, 'capture', { kind: '3d', bbox });
    expect(invalido.isError).toBe(true);
    expect(erroDe(invalido).code).toBe('invalid_params');
    espiao.mockRestore();
  });

  it('selection e cursor operam só na sessão do agente', async () => {
    const { bridge, transport } = await novoBridge();
    const sessao = sessaoUnica(transport);
    const vazia = dados(await chamar(bridge, 'selection'));
    expect(vazia.selection).toEqual([]);

    const definida = dados(await chamar(bridge, 'selection', { ids: ['w1', 'w2'] }));
    expect(definida.selection).toEqual(['w1', 'w2']);
    const adicionada = dados(await chamar(bridge, 'selection', { ids: ['w3'], mode: 'add' }));
    expect(adicionada.selection).toEqual(['w1', 'w2', 'w3']);
    const removida = dados(await chamar(bridge, 'selection', { ids: ['w1'], mode: 'remove' }));
    expect(removida.selection).toEqual(['w2', 'w3']);
    expect(transport.host.sessions.info(sessao.id).selection).toEqual(['w2', 'w3']);

    const lido = dados(await chamar(bridge, 'cursor'));
    expect(lido.cursor).toMatchObject({ x: 0, y: 0, visible: true });
    const movido = dados(await chamar(bridge, 'cursor', { x: 1.5, y: -2, label: 'agente', visible: false }));
    expect(movido.cursor).toMatchObject({ x: 1.5, y: -2, label: 'agente', visible: false });
  });
});

describe('undo por sessão', () => {
  it('só desfaz o lote da própria sessão (undo_not_mine)', async () => {
    const host = createMockHost();
    const a = await novoBridge({ host });
    const b = await novoBridge({ host });
    expect(host.sessions.list()).toHaveLength(2);

    expect(
      dados(await chamar(a.bridge, 'mutate', { commands: [{ type: 'addWall', wall: { id: 'w_a' } }], dryRun: false })),
    ).toMatchObject({ applied: 1 });
    expect(
      dados(await chamar(b.bridge, 'mutate', { commands: [{ type: 'addWall', wall: { id: 'w_b' } }], dryRun: false })),
    ).toMatchObject({ applied: 1 });
    expect(Object.keys(host.project().elements).sort()).toEqual(['w_a', 'w_b']);

    const alheio = await chamar(a.bridge, 'undo');
    expect(alheio.isError).toBe(true);
    expect(erroDe(alheio).code).toBe('forbidden');
    expect(erroDe(alheio).message).toContain('outra sessão');

    expect(dados(await chamar(b.bridge, 'undo'))).toMatchObject({ undone: true, rev: 2 });
    expect(Object.keys(host.project().elements)).toEqual(['w_a']);
    expect(dados(await chamar(a.bridge, 'undo'))).toMatchObject({ undone: true, rev: 1 });
    expect(host.project().elements).toEqual({});

    const vazio = await chamar(a.bridge, 'undo');
    expect(vazio.isError).toBe(true);
    expect(erroDe(vazio).code).toBe('not_found');
  });
});
