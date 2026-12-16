import { expect, it } from 'vitest';
import {
  type ActionResult,
  type CaptureRequest,
  type CaptureResult,
  type DescribedAction,
} from '@hestia/action-api';
import { RevisionHost } from '../actions/rev.ts';
import type { RehearsalDiff } from '../actions/preview.ts';
import { createAuditLog } from './audit.ts';
import { createSessionService, type SessionService } from './host.ts';
import { createRpcHandlers, installRpcHandlers, type ApplyStore, type RpcPorts } from './rpcHandlers.ts';

type Rpc = (metodo: string, params?: Record<string, unknown>) => Promise<unknown>;

interface LojaFake {
  readonly store: ApplyStore;
  readonly aplicados: unknown[];
  readonly rotulos: string[];
  readonly chaves: Array<object | undefined>;
}

const ACOES: readonly DescribedAction[] = [
  {
    id: 'projeto.resumo',
    group: 'query',
    permission: 'model.read',
    title: { pt: 'Resumo', en: 'Summary' },
    mutates: false,
  },
  {
    id: 'parede.criar',
    group: 'model',
    permission: 'actions.model',
    title: { pt: 'Criar parede', en: 'Create wall' },
    mutates: true,
  },
];

const DIFF_OK: RehearsalDiff = {
  ok: true,
  commands: 1,
  created: 1,
  changed: 0,
  deleted: 0,
  errors: [],
  createdIds: ['parede_1'],
  changedIds: [],
  deletedIds: [],
  details: [],
};

const PNG: CaptureResult = { kind: 'plan', mime: 'image/png', base64: 'iVBORw0KGgo=', width: 640, height: 480 };

function lojaFake(inicial = 5): LojaFake {
  let versao = inicial;
  let podeDesfazer = false;
  const aplicados: unknown[] = [];
  const rotulos: string[] = [];
  const chaves: Array<object | undefined> = [];
  const store: ApplyStore = {
    get version() {
      return versao;
    },
    get canUndo() {
      return podeDesfazer;
    },
    transaction(rotulo, fn, sessao) {
      rotulos.push(rotulo);
      chaves.push(sessao);
      const antes = aplicados.length;
      fn();
      if (aplicados.length === antes) return;
      versao += 1;
      podeDesfazer = true;
    },
    exec(comando) {
      aplicados.push(comando);
    },
    undo() {
      versao += 1;
      podeDesfazer = false;
    },
  };
  return { store, aplicados, rotulos, chaves };
}

interface Bancada {
  readonly sessoes: SessionService;
  readonly loja: LojaFake;
  readonly rpc: Rpc;
  readonly chamadas: string[];
  readonly previas: Array<readonly unknown[]>;
  readonly capturas: CaptureRequest[];
}

function montar(extra: { readonly diff?: RehearsalDiff; readonly run?: RpcPorts['run'] } = {}): Bancada {
  const sessoes = createSessionService({ audit: createAuditLog(500) });
  const loja = lojaFake();
  const revision = new RevisionHost(loja.store);
  const chamadas: string[] = [];
  const previas: Array<readonly unknown[]> = [];
  const capturas: CaptureRequest[] = [];
  const portas: RpcPorts = {
    sessions: sessoes,
    list: () => ACOES,
    describe: (id) => ACOES.find((acao) => acao.id === id),
    run:
      extra.run ??
      (async (id, _params, opcoes): Promise<ActionResult> => {
        chamadas.push(`${id}@${opcoes.sessionId}`);
        if (id === 'parede.criar') return { commands: [{ type: 'addWall' }] };
        return { result: { rev: 5, levels: 2 } };
      }),
    capture: {
      capture: async (pedido) => {
        capturas.push(pedido);
        return PNG;
      },
    },
    preview: (commands) => {
      previas.push(commands);
      return extra.diff ?? DIFF_OK;
    },
    checkRev: (rev) => revision.check(rev),
    rev: () => revision.rev(),
    store: loja.store,
  };
  const handlers = createRpcHandlers(portas);
  const rpc: Rpc = async (metodo, params = {}) => {
    const handler = handlers[metodo];
    if (!handler) throw new Error(`método sem handler: ${metodo}`);
    return handler(params);
  };
  return { sessoes, loja, rpc, chamadas, previas, capturas };
}

it('schema.list devolve o catálogo e schema.describe a forma pedida', async () => {
  const b = montar();
  expect(await b.rpc('schema.list')).toEqual({ actions: ACOES });
  expect(await b.rpc('schema.describe', { id: 'parede.criar' })).toEqual(ACOES[1]);
  await expect(b.rpc('schema.describe', { id: 'nao.existe' })).rejects.toMatchObject({ code: 'not_found' });
});

it('action executa consulta e mutação sem aplicar nada', async () => {
  const b = montar();
  const sessao = b.sessoes.open({ name: 'A' });

  expect(await b.rpc('action', { sessionId: sessao.id, id: 'projeto.resumo', params: {} })).toEqual({
    result: { rev: 5, levels: 2 },
  });
  expect(await b.rpc('action', { sessionId: sessao.id, id: 'parede.criar' })).toEqual({
    commands: [{ type: 'addWall' }],
  });
  expect(b.chamadas).toEqual([`projeto.resumo@${sessao.id}`, `parede.criar@${sessao.id}`]);
  expect(b.loja.aplicados).toEqual([]);
  expect(b.loja.rotulos).toEqual([]);
  expect(b.previas).toEqual([]);
});

it('apply grava numa transação, sobe a revisão e audita o rótulo', async () => {
  const b = montar();
  const sessao = b.sessoes.open({ name: 'A' });
  const antes = b.loja.store.version;

  const saida = await b.rpc('apply', {
    sessionId: sessao.id,
    label: 'Parede externa',
    rev: antes,
    commands: [{ type: 'addWall' }, { type: 'addOpening' }],
  });

  expect(saida).toMatchObject({ ok: true, applied: 2, rev: antes + 1, diff: { ok: true, created: 1 } });
  expect(b.loja.aplicados).toEqual([{ type: 'addWall' }, { type: 'addOpening' }]);
  expect(b.loja.rotulos).toEqual(['Parede externa']);
  expect(b.previas).toEqual([[{ type: 'addWall' }, { type: 'addOpening' }]]);
  const auditoria = b.sessoes.audit.list(sessao.id);
  expect(auditoria.some((e) => e.action === 'apply' && e.ok && e.detail === 'Parede externa')).toBe(true);
});

it('apply com dryRun devolve o diff e não grava nada', async () => {
  const b = montar();
  const sessao = b.sessoes.open({ name: 'A' });
  const antes = b.loja.store.version;
  const saida = await b.rpc('apply', {
    sessionId: sessao.id,
    label: 'ensaio',
    rev: antes,
    commands: [{ type: 'addWall' }],
    dryRun: true,
  });
  expect(saida).toMatchObject({ ok: true, applied: 0, rev: antes, diff: { ok: true, created: 1 } });
  expect(b.loja.aplicados).toEqual([]);
  expect(b.loja.rotulos).toEqual([]);
  expect(b.previas).toHaveLength(1);
  expect(b.sessoes.audit.list(sessao.id).some((e) => e.action === 'apply')).toBe(false);
});

it('apply recusa revisão vencida e lote inválido sem tocar no projeto', async () => {
  const vencida = montar();
  const sessao = vencida.sessoes.open({ name: 'A' });
  await expect(
    vencida.rpc('apply', { sessionId: sessao.id, label: 'x', rev: 0, commands: [{ type: 'addWall' }] }),
  ).rejects.toMatchObject({ code: 'conflict' });
  expect(vencida.loja.aplicados).toEqual([]);
  expect(vencida.loja.rotulos).toEqual([]);

  const diffRuim: RehearsalDiff = {
    ...DIFF_OK,
    ok: false,
    created: 0,
    createdIds: [],
    errors: ['[0] parede sem nível'],
    details: [{ index: 0, message: 'parede sem nível' }],
  };
  const invalido = montar({ diff: diffRuim });
  const outra = invalido.sessoes.open({ name: 'B' });
  await expect(
    invalido.rpc('apply', {
      sessionId: outra.id,
      label: 'x',
      rev: invalido.loja.store.version,
      commands: [{ type: 'addWall' }],
    }),
  ).rejects.toMatchObject({ code: 'invalid_params', message: 'parede sem nível' });
  expect(invalido.loja.aplicados).toEqual([]);
});

it('undo desfaz o próprio topo e recusa o lote de outra sessão', async () => {
  const b = montar();
  const a = b.sessoes.open({ name: 'A' });
  const c = b.sessoes.open({ name: 'B' });

  expect(await b.rpc('undo', { sessionId: a.id })).toEqual({
    ok: false,
    code: 'empty',
    message: expect.any(String),
  });

  await b.rpc('apply', { sessionId: a.id, label: 'lote A', rev: 5, commands: [{ type: 'addWall' }] });
  const depoisDeB = await b.rpc('apply', {
    sessionId: c.id,
    label: 'lote B',
    rev: 6,
    commands: [{ type: 'addWall' }],
  });
  expect(depoisDeB).toMatchObject({ ok: true, rev: 7 });

  expect(await b.rpc('undo', { sessionId: a.id })).toMatchObject({ ok: false, code: 'undo_not_mine' });
  expect(b.loja.store.version).toBe(7);

  expect(await b.rpc('undo', { sessionId: c.id })).toEqual({ ok: true, rev: 8 });
  expect(b.loja.store.version).toBe(8);
  expect(b.loja.store.canUndo).toBe(false);
});

it('lote vazio não entra no histórico nem assume o topo', async () => {
  const b = montar();
  const a = b.sessoes.open({ name: 'A' });
  expect(
    await b.rpc('apply', { sessionId: a.id, label: 'vazio', rev: 5, commands: [] }),
  ).toMatchObject({ ok: true, applied: 0, rev: 5 });
  expect(await b.rpc('undo', { sessionId: a.id })).toMatchObject({ ok: false, code: 'empty' });
});

it('selection lê e troca a seleção da sessão (set/add/remove)', async () => {
  const b = montar();
  const a = b.sessoes.open({ name: 'A' });
  const c = b.sessoes.open({ name: 'B' });

  expect(await b.rpc('selection', { sessionId: a.id, ids: ['w1', 'w2'] })).toMatchObject({ selection: ['w1', 'w2'] });
  expect(
    await b.rpc('selection', { sessionId: a.id, ids: ['w2', 'w3'], mode: 'add' }),
  ).toMatchObject({ selection: ['w1', 'w2', 'w3'] });
  expect(await b.rpc('selection', { sessionId: a.id, ids: ['w2'], mode: 'remove' })).toMatchObject({
    selection: ['w1', 'w3'],
  });
  expect(await b.rpc('selection', { sessionId: a.id })).toMatchObject({ selection: ['w1', 'w3'] });
  expect(b.sessoes.info(c.id).selection).toEqual([]);
  await expect(b.rpc('selection', { sessionId: a.id, ids: ['x'], mode: 'trocar' })).rejects.toMatchObject({
    code: 'invalid_params',
  });
});

it('cursor move o ghost da sessão pedida e devolve o estado', async () => {
  const b = montar();
  const a = b.sessoes.open({ name: 'A' });
  await b.rpc('cursor', { sessionId: a.id, x: 1.5, y: 2, label: 'A', visible: true });
  expect(await b.rpc('cursor', { sessionId: a.id })).toMatchObject({
    cursor: { x: 1.5, y: 2, label: 'A', visible: true },
  });
  await b.rpc('cursor', { sessionId: a.id, visible: false });
  expect(b.sessoes.info(a.id).cursor).toMatchObject({ x: 1.5, y: 2, visible: false });
  await expect(b.rpc('cursor', { sessionId: a.id, x: 'um' })).rejects.toMatchObject({ code: 'invalid_params' });
});

it('query roda a consulta da sessão e capture repassa o pedido', async () => {
  const b = montar();
  const a = b.sessoes.open({ name: 'A' });

  expect(await b.rpc('query', { sessionId: a.id, kind: 'projeto.resumo' })).toEqual({
    result: { rev: 5, levels: 2 },
  });
  await expect(b.rpc('query', { sessionId: a.id, kind: 'parede.criar' })).rejects.toMatchObject({
    code: 'invalid_params',
  });

  expect(await b.rpc('capture', { sessionId: a.id, kind: 'plan', levelId: 'lv_1', width: 640 })).toEqual(PNG);
  expect(b.capturas).toEqual([{ kind: 'plan', levelId: 'lv_1', width: 640 }]);
  await expect(b.rpc('capture', { sessionId: a.id, kind: 'sheet' })).resolves.toBe(PNG);
  await expect(b.rpc('capture', { sessionId: a.id, kind: 'pdf' })).rejects.toMatchObject({ code: 'invalid_params' });
});

it('installRpcHandlers registra uma vez só e atende pelo serviço de sessões', async () => {
  const b = montar();
  installRpcHandlers({
    sessions: b.sessoes,
    list: () => ACOES,
    describe: (id) => ACOES.find((acao) => acao.id === id),
    run: async () => ({ result: { ok: true } }),
    capture: { capture: async () => PNG },
    preview: () => DIFF_OK,
    checkRev: () => 0,
    rev: () => 0,
    store: lojaFake().store,
  });
  installRpcHandlers();
  expect(await b.sessoes.rpc('schema.list')).toEqual({ actions: ACOES });
  expect(b.sessoes.audit.list('bridge').some((e) => e.action === 'schema.list' && e.ok)).toBe(true);
});

it('apply com o mesmo group (mesma sessão) reaproveita a chave de agrupamento: o pedido vira um passo de desfazer', async () => {
  const b = montar();
  const sessao = b.sessoes.open({ name: 'Bridge', agent: 'a' });
  const aplicar = (extra: Record<string, unknown>): Promise<unknown> =>
    b.rpc('apply', { sessionId: sessao.id, label: 'lote', commands: [{ type: 'addWall' }], rev: b.loja.store.version, ...extra });
  await aplicar({ group: 'g1' });
  await aplicar({ group: 'g1' });
  await aplicar({ group: 'g2' });
  await aplicar({});
  const [a, c, d, e] = b.loja.chaves;
  expect(a).toBeDefined();
  expect(c).toBe(a);
  expect(d).toBeDefined();
  expect(d).not.toBe(a);
  expect(e).toBeUndefined();
  await expect(aplicar({ group: '' })).rejects.toMatchObject({ code: 'invalid_params' });
});
