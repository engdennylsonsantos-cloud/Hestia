/**
 * Configuração do chat: o ambiente é o padrão do boot e `chat.configure` (painel) sobrepõe em memória.
 *
 * A chave nunca é gravada em disco nem devolvida ao app; este módulo só normaliza/valida os dois caminhos.
 */

import type { ChatConfigureRequest } from '../../../packages/action-api/src/chat.ts';
import { ActionError } from '../../../packages/action-api/src/types.ts';

export const CHAT_DEFAULT_BASE_URL = 'https://api.openai.com/v1';
export const CHAT_MODEL_MAX_CHARS = 120;
export const CHAT_KEY_MAX_CHARS = 4096;

export interface ChatConfig {
  readonly base: string;
  readonly model: string;
  /** Chave do provedor; só vale para `keyBase` (use `chaveParaEnvio`, nunca `key` direto, ao falar com a rede). */
  readonly key: string;
  /** Base para a qual a chave foi informada: a chave nunca é enviada a outro endereço. */
  readonly keyBase: string;
  readonly host: string | undefined;
}

/** Forma canônica de uma base para comparar endereços (protocolo/host em minúsculas, sem barra final). */
export function baseCanonica(base: string): string {
  try {
    const u = new URL(base.trim());
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return base.trim().replace(/\/+$/, '').toLowerCase();
  }
}

export const mesmaBase = (a: string, b: string): boolean => a !== '' && b !== '' && baseCanonica(a) === baseCanonica(b);

function destinoSeguro(base: string): boolean {
  try {
    const u = new URL(base);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * A chave que pode ir para `base`: só se foi configurada para essa mesma base e o canal é https (ou loopback).
 * Qualquer outra combinação devolve vazio: melhor falhar com 401 do que entregar a chave a outro host.
 */
export function chaveParaEnvio(config: ChatConfig, base: string = config.base): string {
  if (!config.key || !mesmaBase(config.keyBase, base) || !destinoSeguro(base)) return '';
  return config.key;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function trimEnv(env: Readonly<Record<string, string | undefined>>, chave: string): string {
  const valor = env[chave];
  return typeof valor === 'string' ? valor.trim() : '';
}

/** Lê a configuração do ambiente; a chave só existe dentro do processo do bridge. */
export function lerConfig(env: Readonly<Record<string, string | undefined>>): ChatConfig {
  const bruto = trimEnv(env, 'HESTIA_CHAT_BASE_URL') || CHAT_DEFAULT_BASE_URL;
  const base = bruto.replace(/\/+$/, '');
  let host: string | undefined;
  try {
    host = new URL(base).host || undefined;
  } catch {
    host = undefined;
  }
  return {
    base,
    model: trimEnv(env, 'HESTIA_CHAT_MODEL'),
    key: trimEnv(env, 'HESTIA_CHAT_API_KEY'),
    keyBase: base,
    host,
  };
}

/** `baseUrl` do painel: http(s), sem credenciais embutidas; devolve a base sem barras finais. */
export function baseDoPainel(valor: unknown): { readonly base: string; readonly host: string | undefined } {
  if (typeof valor !== 'string' || valor.trim().length === 0) {
    throw new ActionError('invalid_params', '"baseUrl" deve ser uma URL http:// ou https://');
  }
  const base = valor.trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new ActionError('invalid_params', '"baseUrl" inválida: use http:// ou https://');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ActionError('invalid_params', '"baseUrl" inválida: use http:// ou https://');
  }
  if (url.username || url.password) {
    throw new ActionError('invalid_params', '"baseUrl" não pode conter usuário/senha');
  }
  return { base, host: url.host || undefined };
}

function modeloDoPainel(valor: unknown): string {
  if (typeof valor !== 'string') {
    throw new ActionError('invalid_params', `"model" deve ter 1..${CHAT_MODEL_MAX_CHARS} caracteres`);
  }
  const model = valor.trim();
  if (model.length === 0 || model.length > CHAT_MODEL_MAX_CHARS) {
    throw new ActionError('invalid_params', `"model" deve ter 1..${CHAT_MODEL_MAX_CHARS} caracteres`);
  }
  return model;
}

/** Chave pode ser vazia (provedor local); o painel a envia uma vez e ela fica só na memória do bridge. */
export function chaveDoPainel(valor: unknown): string {
  if (typeof valor !== 'string') {
    throw new ActionError('invalid_params', `"apiKey" deve ser texto (até ${CHAT_KEY_MAX_CHARS} caracteres)`);
  }
  const key = valor.trim();
  if (key.length > CHAT_KEY_MAX_CHARS) {
    throw new ActionError('invalid_params', `"apiKey" deve ter no máximo ${CHAT_KEY_MAX_CHARS} caracteres`);
  }
  return key;
}

/** Valida o envelope de `chat.configure` antes de tocar no serviço (erro RPC `invalid_params`). */
export function parseChatConfigureRequest(valor: unknown): ChatConfigureRequest {
  if (!isRecord(valor)) throw new ActionError('invalid_params', '"params" de chat.configure deve ser objeto');
  const { base: baseUrl } = baseDoPainel(valor.baseUrl);
  const model = modeloDoPainel(valor.model);
  const apiKey = valor.apiKey;
  if (apiKey !== undefined && (typeof apiKey !== 'string' || apiKey.length > CHAT_KEY_MAX_CHARS)) {
    throw new ActionError('invalid_params', `"apiKey" deve ser texto de até ${CHAT_KEY_MAX_CHARS} caracteres`);
  }
  return { baseUrl, model, ...(typeof apiKey === 'string' ? { apiKey } : {}) };
}

/**
 * Aplica o pedido sobre a configuração atual. `apiKey` ausente mantém a chave já carregada (env ou painel) SÓ se a
 * base continua a mesma em que ela foi informada; com outra base a chave é descartada. String vazia remove a chave,
 * para provedores locais.
 */
export function configDoPedido(request: ChatConfigureRequest, atual: ChatConfig): ChatConfig {
  const { base, host } = baseDoPainel(request.baseUrl);
  const model = modeloDoPainel(request.model);
  const key = request.apiKey === undefined ? chaveParaEnvio(atual, base) : chaveDoPainel(request.apiKey);
  return { base, model, key, keyBase: key ? base : '', host };
}
