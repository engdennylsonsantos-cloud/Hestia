/**
 * Protocolo do agent host: constantes, endereço/token, pareamento 1.1 e o parser do RPC 1.2.
 *
 * O formato está documentado em `wsClient.ts` (que reexporta este módulo). Nada aqui fala com socket, DOM ou projeto:
 * é o pedaço puro, usado pelo cliente e pelos testes do parser.
 */

export const AGENT_PROTOCOL = 'hestia-agent/1.1';
export const AGENT_RPC = '1.2';
export const AGENT_DEFAULT_PORT = 8791;
export const AGENT_MIN_TOKEN = 16;
export const AGENT_MAX_TOKEN = 256;
/** Teto do quadro JSON. Capturas PNG grandes passam por aqui (base64), por isso 4 MiB. */
export const AGENT_FRAME_LIMIT = 4 * 1024 * 1024;
export const AGENT_TIMEOUT_MS = 5_000;

export type AgentClientStatus = 'idle' | 'connecting' | 'pairing' | 'ready' | 'error' | 'closed';

export interface AgentClientState {
  readonly status: AgentClientStatus;
  readonly message: string;
  readonly url: string | null;
}

export interface AgentErrorPayload {
  readonly code: string;
  readonly message: string;
  readonly details?: unknown;
}

export type AgentFrame =
  | { readonly kind: 'challenge'; readonly serverNonce: string }
  | { readonly kind: 'grant' }
  | { readonly kind: 'request'; readonly id: string; readonly method: string; readonly params: Readonly<Record<string, unknown>> }
  | { readonly kind: 'response'; readonly id: string; readonly result?: unknown; readonly error?: AgentErrorPayload }
  | { readonly kind: 'event'; readonly event: string; readonly data?: unknown }
  | { readonly kind: 'invalid'; readonly reason: string };

const NONCE_HEX = /^[0-9a-f]{32}$/;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const invalido = (reason: string): AgentFrame => ({ kind: 'invalid', reason });

const idValido = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

/** Interpreta um quadro recebido. Nunca lança: quadro ruim vira `invalid` e a conexão fecha. */
export function parseAgentFrame(raw: unknown): AgentFrame {
  if (typeof raw !== 'string') return invalido('quadro não textual (binário não faz parte do protocolo)');
  if (raw.length > AGENT_FRAME_LIMIT) return invalido('quadro grande demais');
  let valor: unknown;
  try {
    valor = JSON.parse(raw);
  } catch {
    return invalido('JSON inválido');
  }
  if (!isRecord(valor)) return invalido('envelope não é objeto');
  if (valor.rpc !== undefined && valor.rpc !== AGENT_RPC) {
    return invalido(`RPC não suportado: "${String(valor.rpc).slice(0, 16)}"`);
  }

  if (typeof valor.protocol === 'string') {
    if (valor.protocol !== AGENT_PROTOCOL) return invalido(`protocolo não suportado: "${valor.protocol.slice(0, 32)}"`);
    if (typeof valor.serverNonce !== 'string' || !NONCE_HEX.test(valor.serverNonce)) {
      return invalido('"serverNonce" inválido (16 bytes em hex minúsculo)');
    }
    return { kind: 'challenge', serverNonce: valor.serverNonce };
  }
  if (valor.connected === true || valor.paired === true) return { kind: 'grant' };
  if (typeof valor.event === 'string') {
    if (!valor.event || valor.event.length > 64) return invalido('"event" inválido');
    return { kind: 'event', event: valor.event, ...(valor.data === undefined ? {} : { data: valor.data }) };
  }
  if (typeof valor.method === 'string') {
    if (!valor.method || valor.method.length > 64) return invalido('"method" inválido');
    if (!idValido(valor.id)) return invalido('pedido sem "id" válido');
    if (valor.params !== undefined && !isRecord(valor.params)) return invalido('"params" precisa ser objeto');
    return { kind: 'request', id: valor.id, method: valor.method, params: valor.params ?? {} };
  }
  if (valor.error !== undefined) {
    if (!idValido(valor.id)) return invalido('resposta de erro sem "id" válido');
    if (!isRecord(valor.error)) return invalido('"error" precisa ser objeto');
    const code = valor.error.code;
    const message = valor.error.message;
    if (typeof code !== 'string' || !code || code.length > 40) return invalido('"error.code" inválido');
    if (typeof message !== 'string') return invalido('"error.message" inválido');
    return {
      kind: 'response',
      id: valor.id,
      error: { code, message, ...(valor.error.details === undefined ? {} : { details: valor.error.details }) },
    };
  }
  if (idValido(valor.id) && 'result' in valor) return { kind: 'response', id: valor.id, result: valor.result };
  return invalido('quadro desconhecido');
}

/** Token plausível (16..256 caracteres, sem espaços) ou `null`. */
export function normalizeAgentToken(raw: string): string | null {
  const t = raw.trim();
  return t.length >= AGENT_MIN_TOKEN && t.length <= AGENT_MAX_TOKEN && !/\s/.test(t) ? t : null;
}

/** `ws://127.0.0.1:<porta>/agent`. */
export function agentUrl(port: number = AGENT_DEFAULT_PORT): string {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Porta do bridge inválida: ${String(port)} (use 1024..65535).`);
  }
  return `ws://127.0.0.1:${port}/agent`;
}

/** Normaliza e confere o endereço: só WS em loopback, com porta explícita e caminho `/agent`. */
export function normalizeAgentUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error('Endereço do bridge inválido (use ws://127.0.0.1:7420/agent).');
  }
  if (u.protocol !== 'ws:') throw new Error(`O bridge fala WS em loopback (ws://), não "${u.protocol}".`);
  if (!LOOPBACK.has(u.hostname)) {
    throw new Error('O bridge precisa ser loopback (127.0.0.1, localhost ou ::1): rede é recusada.');
  }
  if (u.username || u.password) throw new Error('O endereço não leva credenciais; o token fica no pareamento 1.1.');
  const porta = Number(u.port);
  if (!Number.isInteger(porta) || porta < 1024 || porta > 65535) {
    throw new Error('Porta do bridge inválida (1024..65535).');
  }
  if (u.pathname !== '' && u.pathname !== '/' && u.pathname !== '/agent') {
    throw new Error('Caminho do bridge inválido (use /agent).');
  }
  return `ws://${u.host}/agent`;
}

/** Prova HMAC-SHA256 em hex, igual à de `pairingProof` no bridge (t1). */
export async function pairingProofHex(token: string, serverNonce: string, clientNonce: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Este ambiente não tem WebCrypto: o pareamento não pode ser feito.');
  const enc = new TextEncoder();
  const key = await subtle.importKey('raw', enc.encode(token.trim()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const assinatura = new Uint8Array(await subtle.sign('HMAC', key, enc.encode(`${AGENT_PROTOCOL}\n${serverNonce}\n${clientNonce}`)));
  let hex = '';
  for (const b of assinatura) hex += b.toString(16).padStart(2, '0');
  return hex;
}

/** Nonce do cliente: 16 bytes em hex minúsculo (32 caracteres). */
export function nonceHex(): string {
  const c = globalThis.crypto;
  if (!c?.getRandomValues) throw new Error('Este ambiente não tem gerador aleatório: o pareamento não pode ser feito.');
  let hex = '';
  for (const b of c.getRandomValues(new Uint8Array(16))) hex += b.toString(16).padStart(2, '0');
  return hex;
}
