/**
 * RPC 1.2 do processo externo (docs/plugins/02-protocolo.md): as portas `actions`/`session`/`capture` viajam como
 * `request` → `response`. O host monta o despachante com as MESMAS portas e portões do script (`actionPorts.ts`); o
 * plugin (testkit/SDK) usa `RpcClient`, que correlaciona respostas por `id` e devolve tipos.
 *
 * Aditivo: um plugin 1.0/1.1 nunca recebe nem precisa entender estas mensagens; um host 1.1 recusa `request`.
 */
import {
  ActionPortError, pluginActionsApi, pluginCaptureApi, pluginSessionApi,
  type ActionCaptureRequest, type ActionCaptureResult, type ActionCursor, type ActionOutcome, type ActionParams,
  type ActionSessionInfo, type ActionSessionOpenOptions, type ActionSummary,
} from './actionPorts.ts';
import type { HostPorts } from './hostPorts.ts';
import { PermissionDeniedError } from './modelPort.ts';
import { CAP_MODEL_READ, CAP_SESSION_OWN, CAP_VIEW_CAPTURE } from './permissions.ts';
import type { Message, RpcError, RpcErrorCode } from './protocol.ts';

export type RpcMethod =
  | 'actions.list' | 'actions.describe' | 'actions.run'
  | 'session.open' | 'session.close' | 'session.info' | 'session.cursor' | 'session.selection'
  | 'capture.run';

export interface RpcParamsMap {
  'actions.list': undefined;
  'actions.describe': { id: string };
  'actions.run': { id: string; params?: ActionParams };
  'session.open': ActionSessionOpenOptions;
  'session.close': { id?: string };
  'session.info': { id: string };
  'session.cursor': { id: string; patch?: Partial<ActionCursor> };
  'session.selection': { id: string; ids?: readonly string[] };
  'capture.run': ActionCaptureRequest;
}

export interface RpcResultsMap {
  'actions.list': readonly ActionSummary[];
  'actions.describe': ActionSummary | null;
  'actions.run': ActionOutcome;
  'session.open': ActionSessionInfo;
  'session.close': { closed: true };
  'session.info': ActionSessionInfo;
  'session.cursor': ActionCursor;
  'session.selection': readonly string[];
  'capture.run': ActionCaptureResult;
}

export type RpcHandler = (method: string, params: Readonly<Record<string, unknown>>) => Promise<unknown>;

/** Recusa de um método RPC (vira `response.error`; nunca fecha a conexão). */
export class RpcCallError extends Error {
  constructor(readonly code: RpcErrorCode, message: string, readonly detail?: Record<string, unknown>) {
    super(message);
    this.name = 'RpcCallError';
  }
}

const invalid = (message: string): never => { throw new RpcCallError('invalid_params', message); };

const text = (v: unknown, name: string, max = 200): string =>
  typeof v === 'string' && v.length > 0 && v.length <= max ? v : invalid(`"${name}" inválido`);

const record = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : invalid('"params" precisa ser objeto');

const list = (v: unknown): readonly string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 200) ? v : invalid('"ids" inválido');

const CAPTURE_KINDS = ['plan', '3d', 'section', 'sheet'] as const;

function captureRequest(params: Readonly<Record<string, unknown>>): ActionCaptureRequest {
  if (typeof params.kind !== 'string' || !CAPTURE_KINDS.includes(params.kind as (typeof CAPTURE_KINDS)[number])) {
    return invalid('"kind" inválido');
  }
  return params as unknown as ActionCaptureRequest;
}

const unavailable = (porta: string): RpcCallError => new RpcCallError('internal', `porta "${porta}" indisponível`);

/**
 * Despachante do host: confere a concessão da porta, fixa o `pluginId` e repassa ao portão de `actionPorts.ts`
 * (que confere de novo o grupo da ação, a posse da sessão e a profundidade). Método desconhecido = `not_found`.
 */
export function createRpcHandler(ports: HostPorts, pluginId: string, granted: () => readonly string[]): RpcHandler {
  const need = (cap: string): void => {
    if (!granted().includes(cap)) throw new RpcCallError('forbidden', `capacidade "${cap}" não concedida`, { capability: cap });
  };
  const actions = ports.actions ? pluginActionsApi(ports.actions, pluginId, granted) : null;
  const session = ports.session ? pluginSessionApi(ports.session, pluginId, granted) : null;
  const capture = ports.capture ? pluginCaptureApi(ports.capture, granted) : null;
  return async (method, params) => {
    switch (method) {
      case 'actions.list':
        need(CAP_MODEL_READ);
        if (!actions) throw unavailable('actions');
        return actions.list();
      case 'actions.describe':
        need(CAP_MODEL_READ);
        if (!actions) throw unavailable('actions');
        return actions.describe(text(params.id, 'id')) ?? null;
      case 'actions.run':
        need(CAP_MODEL_READ);
        if (!actions) throw unavailable('actions');
        return actions.run(text(params.id, 'id'), params.params === undefined ? {} : record(params.params));
      case 'session.open':
        need(CAP_SESSION_OWN);
        if (!session) throw unavailable('session');
        return session.open({ ...(params as unknown as ActionSessionOpenOptions), name: text(params.name, 'name', 40) });
      case 'session.close': {
        need(CAP_SESSION_OWN);
        if (!session) throw unavailable('session');
        session.close(params.id === undefined || params.id === null ? undefined : text(params.id, 'id', 64));
        return { closed: true as const };
      }
      case 'session.info':
        need(CAP_SESSION_OWN);
        if (!session) throw unavailable('session');
        return session.info(text(params.id, 'id', 64));
      case 'session.cursor':
        need(CAP_SESSION_OWN);
        if (!session) throw unavailable('session');
        return session.cursor(text(params.id, 'id', 64), params.patch === undefined ? undefined : (record(params.patch) as unknown as Partial<ActionCursor>));
      case 'session.selection':
        need(CAP_SESSION_OWN);
        if (!session) throw unavailable('session');
        return session.selection(text(params.id, 'id', 64), params.ids === undefined ? undefined : list(params.ids));
      case 'capture.run':
        need(CAP_VIEW_CAPTURE);
        if (!capture) throw unavailable('capture');
        return capture.capture(captureRequest(params));
      default:
        throw new RpcCallError('not_found', `método RPC desconhecido: "${method.slice(0, 64)}"`);
    }
  };
}

const mensagem = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300);

/** Código já no vocabulário do RPC (erros do app, ex. `ActionError`, também trazem `code`). */
function codeOf(e: unknown): RpcErrorCode | null {
  if (typeof e !== 'object' || e === null || !('code' in e)) return null;
  const c = (e as { code?: unknown }).code;
  return c === 'not_found' || c === 'invalid_params' || c === 'forbidden' || c === 'internal' ? c : null;
}

/** Traduz a falha de qualquer porta para os quatro códigos do RPC 1.2. */
export function rpcErrorOf(e: unknown): RpcError {
  if (e instanceof RpcCallError) return { code: e.code, message: e.message, ...(e.detail ? { detail: e.detail } : {}) };
  if (e instanceof PermissionDeniedError) return { code: 'forbidden', message: e.message, detail: { capability: e.capability } };
  if (e instanceof ActionPortError) {
    const code: RpcErrorCode = e.code === 'not_found' ? 'not_found' : e.code === 'depth' ? 'forbidden' : e.code === 'limit' ? 'invalid_params' : 'internal';
    return { code, message: e.message };
  }
  const code = codeOf(e);
  if (code) return { code, message: mensagem(e) };
  if (e instanceof Error && /permission_denied|forbidden/i.test(e.message)) return { code: 'forbidden', message: e.message.slice(0, 300) };
  return { code: 'internal', message: mensagem(e) };
}

interface Pending {
  resolve(v: unknown): void;
  reject(e: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/** Cliente RPC do lado do plugin: `call(method, params)` tipado, com correlação por `id` e tempo máximo. */
export class RpcClient {
  private next = 1;
  private readonly pending = new Map<string, Pending>();

  constructor(private readonly send: (m: Message) => void, private readonly timeoutMs = 30000) {}

  call<M extends RpcMethod>(method: M, params?: RpcParamsMap[M]): Promise<RpcResultsMap[M]> {
    const id = `q${this.next++}`;
    return new Promise<RpcResultsMap[M]>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new RpcCallError('internal', `RPC "${method}" sem resposta em ${this.timeoutMs} ms`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve: (v) => resolve(v as RpcResultsMap[M]), reject, timer });
      this.send({ t: 'request', id, method, params: params === undefined ? {} : (params as unknown as Record<string, unknown>) });
    });
  }

  /** Trata `response`; devolve true quando a mensagem era uma resposta (mesmo órfã). */
  onMessage(m: Message): boolean {
    if (m.t !== 'response') return false;
    const p = this.pending.get(m.id);
    if (!p) return true;
    this.pending.delete(m.id);
    clearTimeout(p.timer);
    if (m.error) p.reject(new RpcCallError(m.error.code, m.error.message, m.error.detail));
    else p.resolve(m.result);
    return true;
  }

  /** Conexão encerrada: nenhum pedido pendente fica preso. */
  close(reason = 'conexão encerrada'): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new RpcCallError('internal', reason));
    }
    this.pending.clear();
  }
}
