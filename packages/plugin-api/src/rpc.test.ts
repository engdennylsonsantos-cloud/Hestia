/**
 * RPC 1.2 do processo externo: o plugin (testkit) chama as portas do host por `request`/`response`. O host usa os
 * mesmos portões do script (`actionPorts.ts`); a falha vira `response.error` (`forbidden`, `not_found`...), nunca fecha
 * a conexão. A 1.1 continua sem RPC.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HostSession, TestPlugin, createMemoryPair,
  type ActionPort, type ActionSessionInfo, type ActionSummary, type CapabilityV2, type CapturePort,
  type HostPorts, type PluginManifestV2, type RpcMethod, type SceneContent, type SessionPort,
} from './index.ts';

const PID = 'com.teste.rpc';
const ACAO: ActionSummary = { id: 'parede.criar', group: 'model', permission: 'actions.model', title: { pt: 'Parede', en: 'Wall' }, mutates: true };
const MANIFESTO = (caps: CapabilityV2[]): PluginManifestV2 => ({
  manifestVersion: 2, id: PID, name: 'RPC de teste', version: '1.0.0', hestiaApi: '1.0', runtime: 'external',
  external: { kind: 'renderer' }, capabilities: caps, dataSchema: 1, contributes: {},
});

interface Chamada { id: string; params: unknown; pluginId: string }
const chamadas: Chamada[] = [];

function portas(): HostPorts {
  const content: SceneContent = { projectName: 'P', entities: [], materials: [], textures: [] };
  const abertas = new Map<string, ActionSessionInfo>();
  let n = 0;
  const acoes: ActionPort = {
    list: () => [ACAO],
    describe: (id) => (id === ACAO.id ? ACAO : undefined),
    run: async (id, params, pluginId) => { chamadas.push({ id, params, pluginId }); return { commands: [{ type: 'addWall', id }] }; },
  };
  const sessoes: SessionPort = {
    open: (o, pluginId) => {
      const s: ActionSessionInfo = {
        id: `ses_${++n}`, name: o.name, color: o.color ?? '#b5523a', agent: o.agent ?? pluginId,
        cursor: { x: 0, y: 0, visible: true, ...o.cursor }, selection: [], view: { kind: 'plan', ...o.view },
      };
      abertas.set(s.id, s);
      return s;
    },
    close: (id, pluginId) => {
      const alvo = id ?? [...abertas.values()].find((s) => s.agent === pluginId)?.id;
      if (!alvo) throw new Error('forbidden');
      abertas.delete(alvo);
    },
    list: (pluginId) => [...abertas.values()].filter((s) => s.agent === pluginId),
    info: (id, pluginId) => {
      const s = abertas.get(id);
      if (!s || s.agent !== pluginId) throw new Error('forbidden');
      return s;
    },
    setCursor: (id, patch, pluginId) => {
      const s = sessoes.info(id, pluginId);
      const atualizado = { ...s, cursor: { ...s.cursor, ...patch } };
      abertas.set(id, atualizado);
      return atualizado;
    },
    setSelection: (id, ids, pluginId) => {
      const s = sessoes.info(id, pluginId);
      const atualizado = { ...s, selection: ids };
      abertas.set(id, atualizado);
      return atualizado;
    },
  };
  const captura: CapturePort = {
    capture: async (r) => ({ kind: r.kind, mime: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB', width: r.width ?? 64, height: r.height ?? 64 }),
  };
  return {
    scene: { projectId: () => 'proj_1', read: () => structuredClone(content), subscribe: () => () => undefined },
    camera: { read: () => null, write: () => false, subscribe: () => () => undefined },
    overrides: { read: () => ({}), set: () => undefined, clear: () => undefined, subscribe: () => () => undefined },
    actions: acoes, session: sessoes, capture: captura,
  };
}

function setup(opts: { caps: CapabilityV2[]; grants: CapabilityV2[]; protocol?: { min: string; max: string } }) {
  const [a, b] = createMemoryPair();
  const erros: string[] = [];
  const host = new HostSession(a, { ports: portas(), grants: opts.grants, onEvent: (e) => { if (e.type === 'incompatible') erros.push(e.code); } });
  const plugin = new TestPlugin(b, {
    protocol: opts.protocol ?? { min: '1.2', max: '1.2' },
    manifest: MANIFESTO(opts.caps),
  });
  plugin.hello();
  return { host, plugin, erros };
}

const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await vi.advanceTimersByTimeAsync(1); };

beforeEach(() => { chamadas.length = 0; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('RPC 1.2 do processo externo', () => {
  it('actions.list/actions.run chegam à porta com o pluginId e devolvem comandos', async () => {
    const s = setup({ caps: ['model.read', 'actions.model'], grants: ['model.read', 'actions.model'] });
    await flush();
    expect(s.plugin.welcome?.protocol).toBe('1.2');
    expect((await s.plugin.call('actions.list')).map((a) => a.id)).toEqual([ACAO.id]);
    const saida = await s.plugin.call('actions.run', { id: ACAO.id, params: { altura: 2.8 } });
    expect(saida.commands).toEqual([{ type: 'addWall', id: ACAO.id }]);
    expect(chamadas).toEqual([{ id: ACAO.id, params: { altura: 2.8 }, pluginId: PID }]);
  });

  it('sem a permissão do grupo a resposta é `forbidden` e nada executa', async () => {
    const s = setup({ caps: ['model.read', 'actions.model'], grants: ['model.read'] });
    await flush();
    await expect(s.plugin.call('actions.run', { id: ACAO.id })).rejects.toMatchObject({ code: 'forbidden' });
    expect(chamadas).toEqual([]);
  });

  it('capture.run devolve o PNG em base64 medido pelo host', async () => {
    const s = setup({ caps: ['view.capture'], grants: ['view.capture'] });
    await flush();
    const png = await s.plugin.call('capture.run', { kind: '3d', width: 320, height: 200 });
    expect(png).toMatchObject({ kind: '3d', mime: 'image/png', width: 320, height: 200 });
    expect(png.base64.length).toBeGreaterThan(0);
  });

  it('session.open cria a sessão PRÓPRIA e session.info a devolve', async () => {
    const s = setup({ caps: ['session.own'], grants: ['session.own'] });
    await flush();
    const sessao = await s.plugin.call('session.open', { name: 'cotas', cursor: { x: 3, y: 4, label: 'IA' }, view: { kind: '3d' } });
    expect(sessao).toMatchObject({ name: 'cotas', agent: PID, cursor: { x: 3, y: 4, label: 'IA' }, view: { kind: '3d' } });
    await expect(s.plugin.call('session.info', { id: sessao.id })).resolves.toMatchObject({ id: sessao.id, selection: [] });
  });

  it('método desconhecido devolve `not_found` sem derrubar a conexão', async () => {
    const s = setup({ caps: [], grants: [] });
    await flush();
    await expect(s.plugin.rpc.call('nao.existe' as unknown as RpcMethod)).rejects.toMatchObject({ code: 'not_found' });
    expect(s.plugin.closed).toBeNull();
  });

  it('1.1 sem RPC continua funcionando e a conexão não recebe nada novo', async () => {
    const s = setup({ caps: ['scene.read'], grants: ['scene.read'], protocol: { min: '1.1', max: '1.1' } });
    await flush();
    expect(s.plugin.welcome?.protocol).toBe('1.1');
    expect(s.plugin.snapshot?.projectId).toBe('proj_1');
    s.plugin.peer.send({ t: 'request', id: 'r1', method: 'actions.list' });
    await flush();
    expect(s.plugin.errors.some((e) => e.code === 'bad_request')).toBe(true);
  });
});
