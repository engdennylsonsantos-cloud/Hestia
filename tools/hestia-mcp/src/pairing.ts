/**
 * Pareamento 1.1 do agent host: constantes, `Host`/`Origin` de loopback e o portão HMAC que libera o RPC 1.2.
 *
 * Separado de `host.ts` para o servidor WS (`wsServer.ts`) usar o portão sem ciclo de importação. O formato
 * congela o que o cliente do app já fala (`apps/web/src/session/wsProtocol.ts`): token de 16..256 caracteres,
 * nonces de 16 bytes em hex minúsculo e `proof = HMAC-SHA256(token, "hestia-agent/1.1\n<server>\n<client>")`.
 */

import { Buffer } from 'node:buffer';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { URL } from 'node:url';
import { ActionError } from '../../../packages/action-api/src/types.ts';

/** Prefixo do servidor local: o APP conecta aqui como cliente (não o contrário). */
export const WS_DEFAULT_BIND = '127.0.0.1';
/** Porta padrão do bridge. O app usa 7420 por padrão; abra o servidor com `HESTIA_AGENT_PORT=7420` se preciso. */
export const WS_DEFAULT_PORT = 8791;
export const PAIRING_PROTOCOL = 'hestia-agent/1.1';
export const PAIRING_MIN_TOKEN = 16;
export const PAIRING_MAX_TOKEN = 256;

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);
const NONCE_HEX = /^[0-9a-f]{32}$/;

/** true para bind/host loopback (`127.0.0.1`, `localhost`, `::1`). Segurança D8: sem rede. */
export function isLoopbackHost(host: string): boolean {
  return LOOPBACK.has(host.trim().toLowerCase().replace(/^\[|\]$/g, ''));
}

/** Extrai o host de um header `Host` (`127.0.0.1:7420`, `[::1]:7420`). */
export function hostnameOf(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase();
  if (h.startsWith('[')) {
    const fim = h.indexOf(']');
    return fim > 0 ? h.slice(1, fim) : h;
  }
  const corte = h.lastIndexOf(':');
  return corte > 0 ? h.slice(0, corte) : h;
}

/** Token 1.1 plausível (16..256 caracteres, sem espaços) ou `null`. Mesma regra do app. */
export function normalizePairingToken(raw: string): string | null {
  const token = raw.trim();
  if (token.length < PAIRING_MIN_TOKEN || token.length > PAIRING_MAX_TOKEN) return null;
  return /\s/.test(token) ? null : token;
}

/** Prova HMAC-SHA256 do token 1.1 sobre protocolo + nonce do servidor + nonce do cliente. */
export function pairingProof(token: string, serverNonce: string, clientNonce: string): string {
  return createHmac('sha256', token)
    .update(`${PAIRING_PROTOCOL}\n${serverNonce}\n${clientNonce}`)
    .digest('hex');
}

export interface GateOptions {
  readonly host?: string;
  readonly port?: number;
  readonly token?: string;
  /** Origens extras aceitas além de loopback/tauri. */
  readonly allowedOrigins?: readonly string[];
}

export interface PeerHeaders {
  readonly host: string;
  readonly origin: string;
}

export interface PairingChallenge {
  readonly protocol: typeof PAIRING_PROTOCOL;
  readonly rpc: '1.2';
  /** Nonce do servidor (16 bytes em hex) que entra no HMAC. */
  readonly serverNonce: string;
}

export interface PairingGrant {
  readonly rpc: '1.2';
  readonly connected: true;
}

/**
 * Portão de pareamento: uma conexão, loopback, `Host`/`Origin` conferidos e prova HMAC antes do RPC 1.2.
 * A comparação da prova é em tempo constante. O servidor WS cria um portão por conexão; `reset` permite reuso.
 */
export class AgentHostGate {
  readonly bind: string;
  readonly port: number;
  private readonly token: string;
  private readonly allowedOrigins: readonly string[];
  private serverNonce = '';
  private connected = false;

  constructor(options: GateOptions = {}) {
    this.bind = options.host ?? WS_DEFAULT_BIND;
    this.port = options.port ?? WS_DEFAULT_PORT;
    if (!isLoopbackHost(this.bind)) {
      throw new ActionError('forbidden', `servidor WS exige bind loopback (D8): "${this.bind}"`);
    }
    // Porta 0 é aceita só para testes: o sistema escolhe uma porta livre.
    if (!Number.isInteger(this.port) || this.port < 0 || this.port > 65535 || (this.port !== 0 && this.port < 1024)) {
      throw new ActionError('invalid_params', `porta do servidor WS inválida: ${this.port}`);
    }
    const token = options.token === undefined ? null : normalizePairingToken(options.token);
    if (!token) {
      throw new ActionError(
        'forbidden',
        `token 1.1 ausente ou inválido (${PAIRING_MIN_TOKEN}..${PAIRING_MAX_TOKEN} caracteres, sem espaços); ` +
          'o servidor não sobe sem pareamento',
      );
    }
    this.token = token;
    this.allowedOrigins = options.allowedOrigins ?? [];
  }

  /** Passo 1: confere Host/Origin e devolve o desafio de pareamento. */
  acceptPeer(peer: PeerHeaders): PairingChallenge {
    if (this.connected) throw new ActionError('forbidden', 'já existe uma conexão pareada (uma por vez)');
    if (!isLoopbackHost(hostnameOf(peer.host))) {
      throw new ActionError('forbidden', `Host não é loopback: "${peer.host}"`);
    }
    if (!this.originAllowed(peer.origin)) {
      throw new ActionError('forbidden', `Origin recusada: "${peer.origin}"`);
    }
    this.serverNonce = randomBytes(16).toString('hex');
    return { protocol: PAIRING_PROTOCOL, rpc: '1.2', serverNonce: this.serverNonce };
  }

  /** Passo 2: confere a prova HMAC do app; só então libera o RPC 1.2. */
  prove(clientNonce: string, proof: string): PairingGrant {
    if (!this.serverNonce) throw new ActionError('forbidden', 'nenhum desafio aberto: chame acceptPeer antes');
    if (!NONCE_HEX.test(clientNonce)) {
      throw new ActionError('invalid_params', 'clientNonce deve ter 16 bytes em hex minúsculo');
    }
    const esperado = pairingProof(this.token, this.serverNonce, clientNonce);
    this.serverNonce = '';
    const recebido = Buffer.from(proof, 'utf8');
    const certo = Buffer.from(esperado, 'utf8');
    if (recebido.length !== certo.length || !timingSafeEqual(recebido, certo)) {
      throw new ActionError('forbidden', 'prova HMAC recusada: token 1.1 não confere');
    }
    this.connected = true;
    return { rpc: '1.2', connected: true };
  }

  get paired(): boolean {
    return this.connected;
  }

  /** Volta ao estado inicial (uma conexão por vez, reabrindo o portão na próxima). */
  reset(): void {
    this.serverNonce = '';
    this.connected = false;
  }

  private originAllowed(origin: string): boolean {
    if (!origin.trim()) return false;
    if (this.allowedOrigins.includes(origin)) return true;
    try {
      const u = new URL(origin);
      return u.hostname === 'tauri.localhost' || isLoopbackHost(u.hostname);
    } catch {
      return false;
    }
  }
}
