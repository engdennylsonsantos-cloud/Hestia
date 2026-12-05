/**
 * Sessões do app (docs/ia/PLANO.md §5.2, D3/D4): cada sessão tem cursor, seleção e vista PRÓPRIOS, desenhados por um
 * cursor ghost. A sessão do agente nunca mexe na seleção/vista globais do `useUi` — quem acompanha é o humano, e só
 * quando pede "Seguir" no painel (aí a vista do humano copia a da sessão, por decisão explícita).
 *
 * O lock de ferramenta (D3) é deste módulo: uma sessão por vez pode segurar a ferramenta interativa; as demais só
 * agem por AÇÕES (`session.rpc`), que não dependem do lock. O kill switch fecha as sessões de agente de uma vez.
 *
 * O contrato de cursor/seleção/vista vem de `@hestia/action-api` (congelado em G0); aqui só se embrulha para emitir
 * eventos, guardar a trilha do cursor e auditar. Sem React e sem depender do controlador: o app liga as pontas em
 * `store.ts` (`configureSessions`).
 */

import {
  ActionError,
  createSessionHost,
  type Cursor,
  type OpenSessionOptions,
  type SessionHost,
  type SessionInfo,
  type SessionView,
  type SessionViewKind,
} from '@hestia/action-api';
import { agentAudit, type AuditLog } from './audit.ts';

/** Pontos guardados na trilha curta do cursor ghost. */
export const TRAIL_MAX = 16;

export interface TrailPoint {
  readonly x: number;
  readonly y: number;
}

export type SessionChange = 'cursor' | 'selection' | 'view';

export type SessionEvent =
  | { readonly type: 'opened'; readonly session: SessionInfo }
  | { readonly type: 'closed'; readonly id: string }
  | { readonly type: 'changed'; readonly session: SessionInfo; readonly what: SessionChange }
  | { readonly type: 'lock'; readonly holder: string | null }
  | { readonly type: 'follow'; readonly id: string | null }
  | { readonly type: 'killed'; readonly closed: readonly string[] };

export type SessionListener = (event: SessionEvent) => void;

/** Metadados que o contrato não carrega (quem pediu a sessão). */
export interface OpenMeta {
  /** Suplemento de origem para a auditoria. */
  readonly pluginId?: string | null;
}

/** Pontas do app injetadas por `store.ts` (mantém este módulo testável sem carregar o controlador). */
export interface SessionHooks {
  /** Revisão do projeto para `session.info`. */
  readonly rev?: () => number;
  /** Dados do projeto para `session.info` (níveis, contagem de elementos, ações, captura). */
  readonly info?: () => Readonly<Record<string, unknown>>;
  /** Aplica a vista da sessão seguida na vista do humano (só "Seguir"). */
  readonly applyView?: (view: SessionView) => void;
}

/** Ponte para métodos de RPC que não são de sessão (ações, captura...): ver `registerRpc`. */
export type RpcHandler = (params: Readonly<Record<string, unknown>>) => unknown | Promise<unknown>;

export interface SessionService {
  open(options: OpenSessionOptions, meta?: OpenMeta): SessionInfo;
  close(id: string): void;
  list(): readonly SessionInfo[];
  info(id: string): SessionInfo;
  setCursor(id: string, patch: Partial<Cursor>): SessionInfo;
  /** Seleção da sessão (D4); as consultas leem por aqui, nunca a do humano. */
  selection(id: string): readonly string[];
  setSelection(id: string, ids: readonly string[]): SessionInfo;
  setView(id: string, patch: Partial<SessionView>): SessionInfo;
  /** Trilha curta do cursor (mais antiga primeiro). */
  trail(id: string): readonly TrailPoint[];
  /** Suplemento que abriu a sessão (`null` para humano/bridge). */
  pluginOf(id: string): string | null;
  lockHolder(): string | null;
  /** Pede a ferramenta interativa para a sessão; outra já segurando → `forbidden`. */
  acquireTool(id: string): void;
  releaseTool(id: string): void;
  /** Confere que a sessão pode dirigir a ferramenta (é a dona do lock). */
  assertInteractive(id: string): void;
  follow(id: string | null): void;
  following(): string | null;
  /** Kill switch: fecha as sessões de agente e solta o lock. Devolve os ids fechados. */
  killSwitch(): readonly string[];
  /** Troca as pontas do app (vista a seguir, revisão do projeto). */
  configure(hooks: SessionHooks): void;
  subscribe(listener: SessionListener): () => void;
  /** Despacha um método do RPC 1.2 do bridge (ver `wsClient.ts`). */
  rpc(method: string, params?: Readonly<Record<string, unknown>>): Promise<unknown>;
  /** Ponte para a integração registrar `action`, `apply`, `capture`, `undo`... sem editar este arquivo. */
  registerRpc(method: string, handler: RpcHandler): () => void;
  readonly audit: AuditLog;
}

export interface SessionServiceOptions {
  readonly host?: SessionHost;
  readonly audit?: AuditLog;
  readonly hooks?: SessionHooks;
}

const TIPOS_VISTA: readonly SessionViewKind[] = ['plan', '3d', 'section'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function exigirTexto(params: Readonly<Record<string, unknown>>, chave: string, max = 200): string {
  const v = params[chave];
  if (typeof v !== 'string' || !v.trim() || v.length > max) {
    throw new ActionError('invalid_params', `"${chave}" precisa ser texto de 1..${max} caracteres`);
  }
  return v;
}

function opcionalTexto(params: Readonly<Record<string, unknown>>, chave: string, max = 200): string | undefined {
  const v = params[chave];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string' || v.length > max) {
    throw new ActionError('invalid_params', `"${chave}" inválido`);
  }
  return v;
}

function vistaDe(valor: unknown): Partial<SessionView> {
  if (valor === undefined) return {};
  if (!isRecord(valor)) throw new ActionError('invalid_params', '"view" precisa ser objeto');
  const saida: { kind?: SessionViewKind; levelId?: string; sectionId?: string; zoom?: number } = {};
  if (valor.kind !== undefined) {
    if (typeof valor.kind !== 'string' || !TIPOS_VISTA.includes(valor.kind as SessionViewKind)) {
      throw new ActionError('invalid_params', `vista inválida: "${String(valor.kind)}"`);
    }
    saida.kind = valor.kind as SessionViewKind;
  }
  const nivel = opcionalTexto(valor, 'levelId');
  if (nivel !== undefined) saida.levelId = nivel;
  const corte = opcionalTexto(valor, 'sectionId');
  if (corte !== undefined) saida.sectionId = corte;
  if (valor.zoom !== undefined) {
    if (typeof valor.zoom !== 'number') throw new ActionError('invalid_params', '"view.zoom" inválido');
    saida.zoom = valor.zoom;
  }
  return saida;
}

function cursorDe(valor: unknown): Partial<Cursor> {
  if (valor === undefined) return {};
  if (!isRecord(valor)) throw new ActionError('invalid_params', '"cursor" precisa ser objeto');
  const saida: { x?: number; y?: number; label?: string; visible?: boolean } = {};
  if (valor.x !== undefined) {
    if (typeof valor.x !== 'number') throw new ActionError('invalid_params', '"cursor.x" inválido');
    saida.x = valor.x;
  }
  if (valor.y !== undefined) {
    if (typeof valor.y !== 'number') throw new ActionError('invalid_params', '"cursor.y" inválido');
    saida.y = valor.y;
  }
  if (valor.label !== undefined) {
    if (typeof valor.label !== 'string') throw new ActionError('invalid_params', '"cursor.label" inválido');
    saida.label = valor.label;
  }
  if (valor.visible !== undefined) {
    if (typeof valor.visible !== 'boolean') throw new ActionError('invalid_params', '"cursor.visible" inválido');
    saida.visible = valor.visible;
  }
  return saida;
}

function idsDe(valor: unknown): readonly string[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', '"ids" precisa ser lista');
  return valor.map((item) => {
    if (typeof item !== 'string') throw new ActionError('invalid_params', '"ids" precisa de textos');
    return item;
  });
}

/** Métodos do RPC 1.2 servidos por este módulo (os de ação entram por ponte, ver `wsClient.ts`). */
export const SESSION_RPC_METHODS = [
  'session.open',
  'session.close',
  'session.list',
  'session.info',
  'session.cursor',
  'session.selection',
  'session.view',
  'session.lock',
  'session.follow',
  'session.stop',
] as const;

/** Serviço de sessões; o app usa o singleton `sessions`. */
export function createSessionService(options: SessionServiceOptions = {}): SessionService {
  const host = options.host ?? createSessionHost();
  const audit = options.audit ?? agentAudit;
  let hooks: SessionHooks = options.hooks ?? {};
  const trilhas = new Map<string, TrailPoint[]>();
  const plugins = new Map<string, string | null>();
  const externos = new Map<string, RpcHandler>();
  const ouvintes = new Set<SessionListener>();
  let holder: string | null = null;
  let seguindo: string | null = null;

  const avisar = (event: SessionEvent): void => {
    for (const ouvinte of ouvintes) ouvinte(event);
  };
  const limpar = (id: string): void => {
    trilhas.delete(id);
    plugins.delete(id);
    if (holder === id) {
      holder = null;
      avisar({ type: 'lock', holder: null });
    }
    if (seguindo === id) {
      seguindo = null;
      avisar({ type: 'follow', id: null });
    }
  };
  const registrar = (id: string, acao: string, ok: boolean, detail?: string): void => {
    audit.record({ sessionId: id, pluginId: plugins.get(id) ?? null, action: acao, ok, ...(detail ? { detail } : {}) });
  };

  const servico: SessionService = {
    audit,
    open(opcoes, meta) {
      const sessao = host.open(opcoes);
      trilhas.set(sessao.id, []);
      plugins.set(sessao.id, meta?.pluginId ?? null);
      registrar(sessao.id, 'session.open', true, sessao.agent ?? 'ui');
      avisar({ type: 'opened', session: sessao });
      return sessao;
    },
    close(id) {
      host.close(id);
      registrar(id, 'session.close', true);
      limpar(id);
      avisar({ type: 'closed', id });
    },
    list: () => host.list(),
    info: (id) => host.info(id),
    setCursor(id, patch) {
      const sessao = host.setCursor(id, patch);
      const trilha = trilhas.get(id) ?? [];
      const ultimo = trilha[trilha.length - 1];
      if (sessao.cursor.visible && (!ultimo || ultimo.x !== sessao.cursor.x || ultimo.y !== sessao.cursor.y)) {
        trilha.push({ x: sessao.cursor.x, y: sessao.cursor.y });
        if (trilha.length > TRAIL_MAX) trilha.splice(0, trilha.length - TRAIL_MAX);
        trilhas.set(id, trilha);
      }
      avisar({ type: 'changed', session: sessao, what: 'cursor' });
      return sessao;
    },
    selection: (id) => host.info(id).selection,
    setSelection(id, ids) {
      const sessao = host.setSelection(id, ids);
      avisar({ type: 'changed', session: sessao, what: 'selection' });
      return sessao;
    },
    setView(id, patch) {
      const sessao = host.setView(id, patch);
      avisar({ type: 'changed', session: sessao, what: 'view' });
      if (seguindo === id) hooks.applyView?.(sessao.view);
      return sessao;
    },
    trail(id) {
      return trilhas.get(id) ?? [];
    },
    pluginOf: (id) => plugins.get(id) ?? null,
    lockHolder: () => holder,
    acquireTool(id) {
      host.info(id);
      if (holder !== null && holder !== id) {
        throw new ActionError('forbidden', `a ferramenta interativa já é da sessão "${holder}"`);
      }
      if (holder === id) return;
      holder = id;
      avisar({ type: 'lock', holder });
    },
    releaseTool(id) {
      if (holder !== id) return;
      holder = null;
      avisar({ type: 'lock', holder: null });
    },
    assertInteractive(id) {
      host.info(id);
      if (holder !== id) {
        throw new ActionError('forbidden', `sessão "${id}" não segura a ferramenta interativa; use ações`);
      }
    },
    follow(id) {
      if (id !== null) {
        const sessao = host.info(id);
        seguindo = id;
        avisar({ type: 'follow', id });
        hooks.applyView?.(sessao.view);
        return;
      }
      seguindo = null;
      avisar({ type: 'follow', id: null });
    },
    following: () => seguindo,
    killSwitch() {
      const fechadas = host.list().filter((s) => s.agent !== null).map((s) => s.id);
      for (const id of fechadas) {
        try {
          host.close(id);
        } catch {
          // Já fechada por outro caminho: o kill switch segue e solta o resto.
        }
        registrar(id, 'session.stop', true, 'kill switch');
        limpar(id);
      }
      if (holder !== null) {
        holder = null;
        avisar({ type: 'lock', holder: null });
      }
      seguindo = null;
      avisar({ type: 'killed', closed: fechadas });
      return fechadas;
    },
    configure(novas) {
      hooks = novas;
    },
    registerRpc(method, handler) {
      const nome = method.trim();
      if (!nome || nome.length > 64) throw new ActionError('invalid_params', `método RPC inválido: "${method}"`);
      if (externos.has(nome)) throw new ActionError('duplicate', `método RPC já registrado: "${nome}"`);
      externos.set(nome, handler);
      return () => {
        externos.delete(nome);
      };
    },
    subscribe(listener) {
      ouvintes.add(listener);
      return () => {
        ouvintes.delete(listener);
      };
    },
    async rpc(method, params = {}) {
      const sessionId = typeof params.sessionId === 'string' ? params.sessionId : 'bridge';
      const pluginId = typeof params.pluginId === 'string' ? params.pluginId : null;
      try {
        const resultado = await despachar(method, params);
        audit.record({ sessionId, pluginId, action: method, ok: true });
        return resultado;
      } catch (erro) {
        audit.record({ sessionId, pluginId, action: method, ok: false, detail: mensagemDe(erro) });
        throw erro;
      }
    },
  };

  function despachar(method: string, params: Readonly<Record<string, unknown>>): unknown {
    switch (method) {
      case 'session.open': {
        const nome = exigirTexto(params, 'name', 40);
        const agente = opcionalTexto(params, 'agent', 40);
        const cor = opcionalTexto(params, 'color');
        return servico.open(
          {
            name: nome,
            ...(cor ? { color: cor } : {}),
            agent: agente ?? 'bridge',
            view: vistaDe(params.view),
            cursor: cursorDe(params.cursor),
          },
          { pluginId: opcionalTexto(params, 'pluginId') ?? null },
        );
      }
      case 'session.close': {
        servico.close(exigirTexto(params, 'sessionId', 64));
        return { closed: true };
      }
      case 'session.list':
        return servico.list();
      case 'session.info': {
        const sessao = servico.info(exigirTexto(params, 'sessionId', 64));
        return { session: sessao, rev: hooks.rev?.() ?? 0, ...(hooks.info?.() ?? {}) };
      }
      case 'session.cursor':
        return servico.setCursor(exigirTexto(params, 'sessionId', 64), cursorDe(params));
      case 'session.selection':
        return servico.setSelection(exigirTexto(params, 'sessionId', 64), idsDe(params.ids));
      case 'session.view':
        return servico.setView(exigirTexto(params, 'sessionId', 64), vistaDe(params));
      case 'session.lock': {
        const id = exigirTexto(params, 'sessionId', 64);
        const acao = params.action ?? 'acquire';
        if (acao !== 'acquire' && acao !== 'release') {
          throw new ActionError('invalid_params', '"action" precisa ser "acquire" ou "release"');
        }
        if (acao === 'acquire') servico.acquireTool(id);
        else servico.releaseTool(id);
        return { holder: servico.lockHolder() };
      }
      case 'session.follow': {
        const id = params.id === null || params.id === undefined ? null : exigirTexto(params, 'id', 64);
        servico.follow(id);
        return { following: servico.following() };
      }
      case 'session.stop':
        return { closed: servico.killSwitch() };
      default: {
        const externo = externos.get(method);
        if (externo) return externo(params);
        throw new ActionError('not_found', `método RPC desconhecido: "${String(method).slice(0, 64)}"`);
      }
    }
  }

  return servico;
}
function mensagemDe(erro: unknown): string {
  if (erro instanceof Error) return erro.message.slice(0, 200);
  return String(erro).slice(0, 200);
}

/** Serviço único do app (a UI e o cliente WS usam este). */
export const sessions = createSessionService();

/** Liga as pontas do app no singleton (revisão do projeto e "Seguir"). */
export function configureSessions(hooks: SessionHooks): void {
  sessions.configure(hooks);
}