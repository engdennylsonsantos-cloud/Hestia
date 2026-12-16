/**
 * Mock do host para desenvolvimento sem o app (D5/§8): registro com ações de exemplo, sessões, captura e um projeto
 * em memória com revisão, ensaio, apply atômico e desfazer por sessão.
 *
 * É a base do bridge MCP (`tools/hestia-mcp`), dos testes de paridade e dos plugins de exemplo ANTES de o app
 * expor as portas. Não é o produto: o host real reusa as mesmas definições de ação e o mesmo contrato.
 */

import { normalizeCapture, type CapturePort, type CaptureRequest, type CaptureResult } from './capture.ts';
import { createActionRegistry, type ActionRegistry } from './registry.ts';
import { createSessionHost, type OpenSessionOptions, type SessionHost, type SessionInfo } from './session.ts';
import type { ActionContext, ActionDef, ActionResult, JsonValue } from './types.ts';

export type MockLevel = { id: string; name: string; elevation: number };
export type MockProject = {
  rev: number;
  levels: MockLevel[];
  elements: Record<string, unknown>;
  nextId: number;
};

/** Contagem do ensaio (mesma forma do `BatchRehearsal` real, reduzida). */
export type MockRehearsal = { created: number; changed: number; deleted: number; errors: string[] };

export type MockApplyResult =
  | { ok: true; applied: number; rev: number; rehearsal: MockRehearsal }
  | { ok: false; code: 'conflict' | 'invalid_params' | 'unsupported' | 'forbidden'; message: string; rev: number };

export type MockHostInfo = {
  session: SessionInfo;
  rev: number;
  levels: readonly MockLevel[];
  elements: number;
  actions: number;
  capture: { kinds: readonly string[] };
};

export interface MockHost {
  readonly registry: ActionRegistry;
  readonly sessions: SessionHost;
  readonly capture: CapturePort;
  info(sessionId: string): MockHostInfo;
  /** Cópia imutável do projeto. */
  project(): MockProject;
  context(sessionId: string): ActionContext;
  apply(
    sessionId: string,
    label: string,
    commands: readonly unknown[],
    opts?: { dryRun?: boolean; baseRev?: number },
  ): MockApplyResult;
  undo(sessionId: string): { ok: true; rev: number } | { ok: false; code: 'empty' | 'undo_not_mine'; message: string };
}

/** PNG 1x1 válido (transparente). O mock devolve este arquivo com as dimensões pedidas no metadado. */
export const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const MAX_COMMANDS = 500;

/** Ações de exemplo: uma de cada grupo, headless, com parâmetros validados. */
export function mockActions(): readonly ActionDef[] {
  return [
    {
      id: 'projeto.resumo',
      group: 'query',
      title: { pt: 'Resumo do projeto', en: 'Project summary' },
      description: { pt: 'Níveis, elementos e revisão.', en: 'Levels, elements and revision.' },
      headless: true,
      mutates: false,
      run(ctx): ActionResult {
        const p = ctx.read() as unknown as MockProject;
        return {
          result: {
            rev: p.rev,
            levels: p.levels.map((l) => ({ id: l.id, name: l.name, elevation: l.elevation })),
            elements: Object.keys(p.elements).length,
          } as unknown as JsonValue,
        };
      },
    },
    {
      id: 'nivel.criar',
      group: 'project',
      title: { pt: 'Criar nível', en: 'Create level' },
      params: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 40 },
          elevation: { type: 'number', minimum: -100, maximum: 1000 },
        },
        required: ['name', 'elevation'],
        additionalProperties: false,
      },
      headless: true,
      mutates: true,
      run(ctx, params): ActionResult {
        const id = ctx.newId('lv');
        return {
          commands: [{ type: 'upsertLevel', level: { id, name: params.name, elevation: params.elevation } }],
          result: { id } as unknown as JsonValue,
        };
      },
    },
    {
      id: 'parede.criar',
      group: 'model',
      title: { pt: 'Criar parede', en: 'Create wall' },
      params: {
        type: 'object',
        properties: {
          a: ponto(),
          b: ponto(),
          height: { type: 'number', minimum: 0.1, maximum: 20, default: 2.8 },
        },
        required: ['a', 'b'],
        additionalProperties: false,
      },
      headless: true,
      mutates: true,
      run(ctx, params): ActionResult {
        const id = ctx.newId('w');
        const { a, b } = params as unknown as { a: { x: number; y: number }; b: { x: number; y: number } };
        return {
          commands: [{ type: 'addWall', wall: { id, kind: 'wall', a, b, height: params.height ?? 2.8 } }],
          result: { id } as unknown as JsonValue,
        };
      },
    },
  ];
}

function ponto(): NonNullable<ActionDef['params']> {
  return {
    type: 'object',
    properties: { x: { type: 'number', minimum: -1e6, maximum: 1e6 }, y: { type: 'number', minimum: -1e6, maximum: 1e6 } },
    required: ['x', 'y'],
    additionalProperties: false,
  };
}

export function createMockHost(opts: { projeto?: Partial<MockProject>; sessions?: SessionHost } = {}): MockHost {
  const projeto: MockProject = {
    rev: 1,
    levels: [
      { id: 'lv_0', name: 'Térreo', elevation: 0 },
      { id: 'lv_1', name: 'Pavimento 2', elevation: 3 },
    ],
    elements: {},
    nextId: 1,
    ...opts.projeto,
  };
  const registry = createActionRegistry(mockActions());
  const sessions = opts.sessions ?? createSessionHost();
  const pilha: Array<{ sessionId: string; antes: MockProject }> = [];

  const copia = (): MockProject => structuredClone(projeto);
  const exigirSessao = (id: string): SessionInfo => sessions.info(id);

  const engenho = (sessionId: string): ActionContext => ({
    sessionId,
    pluginId: null,
    rev: projeto.rev,
    read: () => copia() as unknown as { readonly [k: string]: unknown },
    newId: (prefix) => {
      let id = `${prefix}_${projeto.nextId}`;
      projeto.nextId += 1;
      while (projeto.elements[id] !== undefined || projeto.levels.some((l) => l.id === id)) {
        id = `${prefix}_${projeto.nextId}`;
        projeto.nextId += 1;
      }
      return id;
    },
  });

  const ensaiar = (commands: readonly unknown[]): MockRehearsal => {
    const r: MockRehearsal = { created: 0, changed: 0, deleted: 0, errors: [] };
    if (!Array.isArray(commands)) {
      r.errors.push('commands não é lista');
      return r;
    }
    if (commands.length > MAX_COMMANDS) r.errors.push(`mais de ${MAX_COMMANDS} comandos`);
    commands.forEach((bruto, i) => {
      const c = bruto as { type?: unknown };
      if (!c || typeof c !== 'object' || typeof c.type !== 'string') {
        r.errors.push(`[${i}] comando sem tipo`);
        return;
      }
      if (c.type === 'upsertLevel') r.changed += 1;
      else if (c.type === 'addWall') r.created += 1;
      else if (c.type === 'deleteElements') r.deleted += 1;
      else r.errors.push(`[${i}] tipo não suportado no mock: ${c.type}`);
    });
    return r;
  };

  const aplicar = (commands: readonly unknown[]): void => {
    for (const bruto of commands) {
      const c = bruto as Record<string, unknown> & { type: string };
      if (c.type === 'upsertLevel') {
        const nivel = c.level as MockLevel;
        const i = projeto.levels.findIndex((l) => l.id === nivel.id);
        if (i >= 0) projeto.levels[i] = nivel;
        else projeto.levels.push(nivel);
        projeto.levels.sort((a, b) => a.elevation - b.elevation);
      } else if (c.type === 'addWall') {
        const parede = c.wall as { id: string };
        projeto.elements[parede.id] = parede;
      } else if (c.type === 'deleteElements') {
        for (const id of c.ids as string[]) delete projeto.elements[id];
      }
    }
    projeto.rev += 1;
  };

  const host: MockHost = {
    registry,
    sessions,
    capture: {
      async capture(req: CaptureRequest): Promise<CaptureResult> {
        const n = normalizeCapture(req);
        return { kind: n.kind, mime: 'image/png', base64: PNG_1X1, width: n.width, height: n.height };
      },
    },
    info(sessionId) {
      const session = exigirSessao(sessionId);
      return {
        session,
        rev: projeto.rev,
        levels: projeto.levels.map((l) => ({ ...l })),
        elements: Object.keys(projeto.elements).length,
        actions: registry.list().length,
        capture: { kinds: ['plan', '3d', 'section', 'sheet'] },
      };
    },
    project: copia,
    context: engenho,
    apply(sessionId, label, commands, o = {}) {
      exigirSessao(sessionId);
      const rev = projeto.rev;
      if (o.baseRev !== undefined && o.baseRev !== rev) {
        return { ok: false, code: 'conflict', message: `revisão ${o.baseRev} vencida (atual ${rev})`, rev };
      }
      const rehearsal = ensaiar(commands);
      if (rehearsal.errors.length > 0) {
        return { ok: false, code: 'invalid_params', message: rehearsal.errors.join('; '), rev };
      }
      if (o.dryRun) return { ok: true, applied: 0, rev, rehearsal };
      if (!label.trim()) return { ok: false, code: 'invalid_params', message: 'rótulo vazio', rev };
      pilha.push({ sessionId, antes: copia() });
      aplicar(commands);
      return { ok: true, applied: commands.length, rev: projeto.rev, rehearsal };
    },
    undo(sessionId) {
      exigirSessao(sessionId);
      const topo = pilha[pilha.length - 1];
      if (!topo) return { ok: false, code: 'empty', message: 'nada para desfazer' };
      if (topo.sessionId !== sessionId) {
        return { ok: false, code: 'undo_not_mine', message: 'o topo da pilha é de outra sessão' };
      }
      pilha.pop();
      projeto.rev = topo.antes.rev;
      projeto.levels = topo.antes.levels;
      projeto.elements = topo.antes.elements;
      projeto.nextId = topo.antes.nextId;
      return { ok: true, rev: projeto.rev };
    },
  };
  return host;
}

/** Atalho para testes: abre uma sessão e devolve o contexto pronto. */
export function abrirSessao(host: MockHost, options: OpenSessionOptions = { name: 'teste' }): { id: string; ctx: ActionContext } {
  const s = host.sessions.open({ ...options, agent: options.agent ?? 'teste' });
  return { id: s.id, ctx: host.context(s.id) };
}
