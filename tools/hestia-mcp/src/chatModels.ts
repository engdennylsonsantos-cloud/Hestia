/**
 * Catálogo de modelos do provedor de chat (`GET {base}/models`).
 *
 * O painel pede a lista para montar um seletor em vez de exigir o nome digitado. A chave, quando existe, fica só no
 * processo do bridge: a resposta ao app tem apenas `{ id, ownedBy? }`. Aceita o formato OpenAI (`{data:[{id, owned_by}]}`)
 * e o do Ollama (`{models:[{name}]}`); a lista sai normalizada (id não vazio, sem duplicatas, ordenada, até 500).
 */

import type { ChatModel, ChatModelsRequest, ChatModelsResult } from '../../../packages/action-api/src/chat.ts';
import { ActionError } from '../../../packages/action-api/src/types.ts';
import { baseDoPainel, chaveDoPainel } from './chatConfig.ts';

/** Teto de modelos devolvidos ao painel (provedores grandes como OpenRouter passam disso). */
export const CHAT_MODELS_MAX = 500;
/** Tempo máximo da listagem; catálogo de provedor local responde em milissegundos. */
export const CHAT_MODELS_TIMEOUT_MS = 15_000;
/** Teto do detalhe de erro do provedor (evita mensagem gigante no RPC). */
const MAX_ERROR_DETAIL = 400;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Mesma redação do stream: a chave nunca aparece na mensagem de erro. */
function redigir(texto: string, chave: string): string {
  const semChave = chave ? texto.split(chave).join('[chave removida]') : texto;
  const limpo = semChave.trim();
  return limpo.length > MAX_ERROR_DETAIL ? `${limpo.slice(0, MAX_ERROR_DETAIL)}…` : limpo;
}

/** Valida o envelope de `chat.models`: base http(s) sem credenciais (opcional) e chave opcional (até 4096). */
export function parseChatModelsRequest(valor: unknown): ChatModelsRequest {
  if (!isRecord(valor)) throw new ActionError('invalid_params', '"params" de chat.models deve ser objeto');
  const baseUrl = valor.baseUrl === undefined ? undefined : baseDoPainel(valor.baseUrl).base;
  const apiKey = valor.apiKey === undefined ? undefined : chaveDoPainel(valor.apiKey);
  return { ...(baseUrl === undefined ? {} : { baseUrl }), ...(apiKey === undefined ? {} : { apiKey }) };
}

/** `GET {base}/models` com join tolerante a barra final (a base já vem normalizada). */
function urlDosModelos(base: string): string {
  return `${base.replace(/\/+$/, '')}/models`;
}

async function corpoDoErro(resposta: Response): Promise<string> {
  try {
    const texto = await resposta.text();
    try {
      const json: unknown = JSON.parse(texto);
      if (isRecord(json) && isRecord(json.error) && typeof json.error.message === 'string') {
        return json.error.message;
      }
    } catch {
      // corpo não-JSON: usa o texto cru
    }
    return texto.trim() || `HTTP ${resposta.status}`;
  } catch {
    return `HTTP ${resposta.status}`;
  }
}

/** Itens das duas formas aceitas; qualquer outro envelope é resposta inválida do provedor. */
function itensDeModelos(json: unknown): readonly Record<string, unknown>[] {
  if (isRecord(json)) {
    if (Array.isArray(json.data)) return json.data.filter(isRecord);
    if (Array.isArray(json.models)) return json.models.filter(isRecord);
  }
  throw new ActionError('internal', 'resposta do provedor sem lista de modelos (esperava "data" ou "models")');
}

/** Normaliza e limita o catálogo: id texto não vazio, sem duplicatas, em ordem de id. */
function normalizarModelos(json: unknown): ChatModel[] {
  const porId = new Map<string, ChatModel>();
  for (const item of itensDeModelos(json)) {
    const bruto = typeof item.id === 'string' ? item.id : item.name;
    const id = typeof bruto === 'string' ? bruto.trim() : '';
    if (!id) continue;
    const dono = typeof item.owned_by === 'string' ? item.owned_by.trim() : '';
    const anterior = porId.get(id);
    if (anterior?.ownedBy !== undefined) continue;
    porId.set(id, dono ? { id, ownedBy: dono } : { id });
  }
  return [...porId.values()]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, CHAT_MODELS_MAX);
}

/**
 * Lista os modelos do provedor informado. Não altera a configuração do chat nem a stream em andamento: `baseUrl` e
 * `apiKey` valem só para esta chamada (o painel pode listar antes de salvar a configuração).
 */
export async function listarModelos(
  request: ChatModelsRequest & { readonly baseUrl: string },
  fetchImpl: typeof globalThis.fetch,
): Promise<ChatModelsResult> {
  const { base } = baseDoPainel(request.baseUrl);
  const chave = request.apiKey === undefined ? '' : chaveDoPainel(request.apiKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHAT_MODELS_TIMEOUT_MS);
  try {
    let resposta: Response;
    try {
      resposta = await fetchImpl(urlDosModelos(base), {
        method: 'GET',
        headers: {
          accept: 'application/json',
          ...(chave ? { authorization: `Bearer ${chave}` } : {}),
        },
        signal: controller.signal,
      });
    } catch (erro) {
      if (controller.signal.aborted) {
        throw new ActionError(
          'internal',
          `não foi possível listar os modelos: o provedor não respondeu em ${CHAT_MODELS_TIMEOUT_MS / 1000}s`,
        );
      }
      const motivo = erro instanceof Error ? erro.message : String(erro);
      throw new ActionError('internal', `não foi possível listar os modelos: ${redigir(motivo, chave)}`);
    }
    if (!resposta.ok) {
      const detalhe = redigir(await corpoDoErro(resposta), chave);
      const codigo = resposta.status >= 400 && resposta.status < 500 ? 'invalid_params' : 'internal';
      throw new ActionError(codigo, `o provedor recusou a lista de modelos (HTTP ${resposta.status}): ${detalhe}`);
    }
    let json: unknown;
    try {
      json = JSON.parse(await resposta.text());
    } catch {
      throw new ActionError('internal', 'resposta inválida do provedor: JSON malformado na lista de modelos');
    }
    return { models: normalizarModelos(json) };
  } finally {
    clearTimeout(timer);
  }
}
