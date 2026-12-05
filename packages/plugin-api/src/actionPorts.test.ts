import { describe, expect, it } from 'vitest';
import {
  ACTION_CALL_DEPTH_MAX,
  ActionPortError,
  PermissionDeniedError,
  pluginActionsApi,
  pluginCaptureApi,
  pluginSessionApi,
  type ActionPort,
  type ActionSessionInfo,
  type ActionSummary,
  type CapturePort,
  type SessionPort,
} from './index.ts';
import { resolveLimits } from './limits.ts';
import { ScriptHost, type ScriptPorts, type WorkerLike } from './scriptHost.ts';
import { installWorkerRuntime } from './workerRuntime.ts';

/** Worker em memória: roda o runtime real do Worker no mesmo thread (mesmo padrão dos testes do ScriptHost). */
function workerEmMemoria(): WorkerLike {
  const scope = { postMessage: (_m: unknown): void => undefined, onmessage: null as ((e: { data: unknown }) => void) | null };
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (m) => setTimeout(() => scope.onmessage?.({ data: m }), 0),
    terminate: () => undefined,
  };
  scope.postMessage = (m) => setTimeout(() => w.onmessage?.({ data: m }), 0);
  installWorkerRuntime(scope, {
    loadModule: (code) => import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`) as Promise<Record<string, unknown>>,
  });
  return w;
}

const PID = 'com.exemplo.cotas';
const GRANTS_MODEL = ['model.read', 'actions.model'];

const acao = (id: string, group: ActionSummary['group'] = 'model'): ActionSummary => ({
  id, group, permission: group === 'query' ? 'model.read' : `actions.${group}`, title: { pt: id, en: id }, mutates: group !== 'query',
});

const porta = (): ActionPort => ({
  list: () => [acao('nivel.criar', 'project'), acao('parede.criar')],
  describe: (id) => (id === 'nivel.criar' ? acao(id, 'project') : id === 'parede.criar' ? acao(id) : undefined),
  run: async (id, params) => ({ commands: [{ type: id, params }] }),
});

const sessao = (id: string, dono: string): ActionSessionInfo => ({
  id, name: id, color: '#b5523a', agent: dono,
  cursor: { x: 0, y: 0, visible: true }, selection: [], view: { kind: 'plan' },
});

describe('portão de ações', () => {
  it('sem `model.read` nem o catálogo é visível', () => {
    const api = pluginActionsApi(porta(), PID, () => []);
    expect(() => api.list()).toThrow(PermissionDeniedError);
    expect(() => api.list()).toThrow(/permission_denied: model.read/);
    expect(() => api.describe('nivel.criar')).toThrow(/permission_denied: model.read/);
  });

  it('executa ação do host só com a permissão do GRUPO (o host recebe o pluginId)', async () => {
    const recebidas: Array<{ id: string; pluginId: string; params: unknown }> = [];
    const base = porta();
    const api = pluginActionsApi(
      { ...base, run: async (id, params, pluginId) => { recebidas.push({ id, pluginId, params }); return base.run(id, params, pluginId); } },
      PID,
      () => GRANTS_MODEL,
    );
    const r = await api.run('parede.criar', { comeco: { x: 0, y: 0 } });
    expect(recebidas).toEqual([{ id: 'parede.criar', pluginId: PID, params: { comeco: { x: 0, y: 0 } } }]);
    expect(r.commands).toEqual([{ type: 'parede.criar', params: { comeco: { x: 0, y: 0 } } }]);

    // `nivel.criar` é do grupo project: com só `actions.model` concedida, é recusada.
    await expect(api.run('nivel.criar')).rejects.toThrow(/permission_denied: actions.project/);
  });

  it('ação desconhecida devolve erro de porta, não executa', async () => {
    const api = pluginActionsApi(porta(), PID, () => GRANTS_MODEL);
    await expect(api.run('nao.existe')).rejects.toMatchObject({ code: 'not_found' });
  });

  it(`limita a profundidade da cadeia de ações a ${ACTION_CALL_DEPTH_MAX}`, async () => {
    const ref: { api?: ReturnType<typeof pluginActionsApi> } = {};
    const recursiva: ActionPort = {
      list: () => [acao('parede.criar')],
      describe: () => acao('parede.criar'),
      // Simula ação contribuída que chama outra ação pelo `ctx.actions` do MESMO suplemento.
      run: async () => ({ commands: [], result: await ref.api?.run('parede.criar') }),
    };
    const api = pluginActionsApi(recursiva, PID, () => GRANTS_MODEL);
    ref.api = api;
    await expect(api.run('parede.criar')).rejects.toBeInstanceOf(ActionPortError);
    await expect(api.run('parede.criar')).rejects.toMatchObject({ code: 'depth' });
  });

  it('a profundidade volta ao normal depois de uma chamada concluída', async () => {
    const api = pluginActionsApi(porta(), PID, () => GRANTS_MODEL);
    for (let i = 0; i < 5; i++) await expect(api.run('parede.criar')).resolves.toBeTruthy();
  });
});

describe('portão de sessões', () => {
  const abertas = new Map<string, ActionSessionInfo>([['ses_1', sessao('ses_1', PID)]]);
  const port: SessionPort = {
    open: (o, pluginId) => {
      const s = { ...sessao('ses_2', pluginId), name: o.name };
      abertas.set(s.id, s);
      return s;
    },
    close: (id) => { abertas.delete(id ?? 'ses_1'); },
    list: (pluginId) => [...abertas.values()].filter((s) => s.agent === pluginId),
    info: (id, pluginId) => {
      const s = abertas.get(id);
      if (!s || s.agent !== pluginId) throw new Error('forbidden');
      return s;
    },
    setCursor: (id, patch, pluginId) => {
      const s = { ...sessao(id, pluginId), cursor: { x: patch.x ?? 0, y: patch.y ?? 0, visible: patch.visible ?? true } };
      abertas.set(id, s);
      return s;
    },
    setSelection: (id, ids, pluginId) => {
      const s = { ...sessao(id, pluginId), selection: ids };
      abertas.set(id, s);
      return s;
    },
  };

  it('exige `session.own` a cada chamada', () => {
    const api = pluginSessionApi(port, PID, () => []);
    expect(() => api.list()).toThrow(PermissionDeniedError);
    expect(() => api.open({ name: 'minha' })).toThrow(/session.own/);
  });

  it('abre, lista e lê cursor/seleção da PRÓPRIA sessão', () => {
    abertas.set('ses_2', sessao('ses_2', PID));
    const api = pluginSessionApi(port, PID, () => ['session.own']);
    expect(api.list().map((s) => s.id)).toEqual(['ses_1', 'ses_2']);
    expect(api.open({ name: 'cotas' }).name).toBe('cotas');
    expect(api.cursor('ses_1', { x: 2, y: 3 })).toEqual({ x: 2, y: 3, visible: true });
    expect(api.cursor('ses_1')).toEqual({ x: 2, y: 3, visible: true });
    expect(api.selection('ses_1', ['parede_1'])).toEqual(['parede_1']);
    expect(api.selection('ses_1')).toEqual(['parede_1']);
    api.close('ses_2');
    expect(api.list().map((s) => s.id)).toEqual(['ses_1']);
  });

  it('sessão de outro dono não é acessível', () => {
    const api = pluginSessionApi(port, 'outro.plugin', () => ['session.own']);
    expect(() => api.info('ses_1')).toThrow(/forbidden/);
    expect(() => api.cursor('ses_1')).toThrow(/forbidden/);
  });
});

describe('portão de captura', () => {
  const port: CapturePort = { capture: async (r) => ({ kind: r.kind, mime: 'image/png', base64: 'AAAA', width: r.width ?? 64, height: r.height ?? 64 }) };

  it('exige `view.capture` e devolve o PNG do host', async () => {
    const negado = pluginCaptureApi(port, () => ['model.read']);
    expect(() => negado.capture({ kind: '3d' })).toThrow(/permission_denied: view.capture/);

    const api = pluginCaptureApi(port, () => ['view.capture']);
    await expect(api.capture({ kind: '3d', width: 320, height: 200 })).resolves.toEqual({ kind: '3d', mime: 'image/png', base64: 'AAAA', width: 320, height: 200 });
  });
});

describe('ctx do Worker (ADR 0060)', () => {
  it('entrega ctx.actions/session/capture só com as concessões e leva as chamadas ao host', async () => {
    const recebidas: string[] = [];
    const ports: ScriptPorts = {
      actionsList: () => { recebidas.push('list'); return [acao('parede.criar')]; },
      actionsDescribe: (id) => { recebidas.push(`describe:${id}`); return acao('parede.criar'); },
      actionsRun: (id) => { recebidas.push(`run:${id}`); return { commands: [{ type: 'addWall' }] }; },
      sessionOpen: (o) => { recebidas.push(`open:${(o as { name: string }).name}`); return sessao('ses_9', PID); },
      capture: (r) => { recebidas.push(`capture:${(r as { kind: string }).kind}`); return { kind: '3d', mime: 'image/png', base64: 'AA', width: 64, height: 64 }; },
    };
    const codigo = `
      export async function usa(ctx) {
        const lista = await ctx.actions.list();
        const resumo = await ctx.actions.describe('parede.criar');
        const r = await ctx.actions.run('parede.criar', { altura: 3 });
        const s = await ctx.session.open({ name: 'cotas' });
        const png = await ctx.capture({ kind: '3d' });
        return { n: lista.length, grupo: resumo.group, comandos: r.commands.length, sessao: s.id, png: png.base64 };
      }
      export async function semPermissao(ctx) {
        return { actions: typeof ctx.actions, session: typeof ctx.session, capture: typeof ctx.capture };
      }`;
    const host = new ScriptHost({
      pluginId: PID, code: codigo, limits: resolveLimits(), grants: ['model.read', 'actions.model', 'session.own', 'view.capture'],
      ports, createWorker: workerEmMemoria, log: () => undefined, onFailed: () => undefined,
    });
    await expect(host.call('usa')).resolves.toEqual({ n: 1, grupo: 'model', comandos: 1, sessao: 'ses_9', png: 'AA' });
    expect(recebidas).toEqual(['list', 'describe:parede.criar', 'run:parede.criar', 'open:cotas', 'capture:3d']);

    const negado = new ScriptHost({ pluginId: PID, code: codigo, limits: resolveLimits(), grants: [], ports, createWorker: workerEmMemoria, log: () => undefined, onFailed: () => undefined });
    await expect(negado.call('semPermissao')).resolves.toEqual({ actions: 'undefined', session: 'undefined', capture: 'undefined' });
  });
});
