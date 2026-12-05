/**
 * Corpo OpenAI e leitura do SSE do chat (texto e tool calling).
 *
 * O bridge fala o dialeto OpenAI-compatible: mensagens `assistant` podem carregar `tool_calls` e cada resultado volta
 * como mensagem `tool` com `tool_call_id`. O parser é tolerante de propósito (provedores variam o envelope) e ignora
 * `reasoning_content`, que não interessa ao painel.
 */

import { CHAT_LIMITS, type ChatImage } from '../../../packages/action-api/src/chat.ts';
import type { ChatToolDefinition } from './chatTools.ts';

export type ChatContentPart =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'image_url'; readonly image_url: { readonly url: string } };

export interface WireToolCall {
  readonly id: string;
  readonly type: 'function';
  readonly function: { readonly name: string; readonly arguments: string };
}

export interface WireMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string | readonly ChatContentPart[] | null;
  readonly tool_calls?: readonly WireToolCall[];
  readonly tool_call_id?: string;
}

export interface WireBody {
  readonly model: string;
  readonly messages: readonly WireMessage[];
  readonly stream: true;
  readonly tools?: readonly ChatToolDefinition[];
  readonly tool_choice?: 'auto';
  readonly parallel_tool_calls?: boolean;
}

/** Delta de tool call no SSE: os campos chegam fatiados por `index` e são acumulados pelo serviço. */
export interface RawToolCallDelta {
  readonly index: number;
  readonly id?: string;
  readonly name?: string;
  readonly arguments?: string;
}

export interface SseDelta {
  readonly text?: string;
  readonly toolCalls?: readonly RawToolCallDelta[];
  readonly error?: string;
}

export type BuildResult =
  | { readonly messages: readonly WireMessage[] }
  | { readonly error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parteImagem(imagem: ChatImage): ChatContentPart | string {
  if (imagem.mime !== 'image/png') return '"images" só aceita PNG (mime "image/png")';
  if (typeof imagem.base64 !== 'string' || imagem.base64.length === 0) return 'imagem sem base64';
  if (imagem.base64.length > CHAT_LIMITS.maxImageBase64) {
    return `imagem acima do limite (${CHAT_LIMITS.maxImageBase64} caracteres em base64)`;
  }
  return { type: 'image_url', image_url: { url: `data:image/png;base64,${imagem.base64}` } };
}

/** Converte o histórico no corpo OpenAI: texto puro vira `content: string`; com imagem, lista de partes. */
export function montarMensagens(historico: readonly ChatImageMessage[]): BuildResult {
  const mensagens: WireMessage[] = [];
  for (const mensagem of historico) {
    const imagens = mensagem.images;
    if (imagens === undefined || imagens.length === 0) {
      mensagens.push({ role: mensagem.role, content: mensagem.text });
      continue;
    }
    if (imagens.length > CHAT_LIMITS.maxImages) {
      return { error: `uma mensagem aceita no máximo ${CHAT_LIMITS.maxImages} imagens` };
    }
    const partes: ChatContentPart[] = [];
    if (mensagem.text) partes.push({ type: 'text', text: mensagem.text });
    for (const imagem of imagens) {
      const parte = parteImagem(imagem);
      if (typeof parte === 'string') return { error: parte };
      partes.push(parte);
    }
    mensagens.push({ role: mensagem.role, content: partes });
  }
  return { messages: mensagens };
}

/** O mínimo que o construtor de mensagens precisa do histórico do app. */
export interface ChatImageMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly text: string;
  readonly images?: readonly ChatImage[];
}

function lerToolCalls(valor: unknown): RawToolCallDelta[] {
  if (!Array.isArray(valor)) return [];
  const saida: RawToolCallDelta[] = [];
  for (const item of valor) {
    if (!isRecord(item)) continue;
    const funcao = isRecord(item.function) ? item.function : {};
    const indice = typeof item.index === 'number' && Number.isInteger(item.index) ? item.index : 0;
    saida.push({
      index: indice,
      ...(typeof item.id === 'string' ? { id: item.id } : {}),
      ...(typeof funcao.name === 'string' ? { name: funcao.name } : {}),
      ...(typeof funcao.arguments === 'string' ? { arguments: funcao.arguments } : {}),
    });
  }
  return saida;
}

/** Lê um `data:` SSE: devolve texto, tool calls e/ou a mensagem de erro do provedor. */
export function lerEventoSse(dados: string): SseDelta {
  let json: unknown;
  try {
    json = JSON.parse(dados);
  } catch {
    return { error: 'SSE inválido do provedor (JSON malformado)' };
  }
  if (!isRecord(json)) return {};
  if (isRecord(json.error) && typeof json.error.message === 'string') return { error: json.error.message };
  const escolhas = json.choices;
  if (!Array.isArray(escolhas)) return {};
  const primeira = escolhas[0];
  if (!isRecord(primeira)) return {};
  const delta = isRecord(primeira.delta) ? primeira.delta : undefined;
  const texto = delta?.content ?? primeira.text;
  const toolCalls = lerToolCalls(delta?.tool_calls);
  return {
    ...(typeof texto === 'string' && texto ? { text: texto } : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
  };
}

/** Linhas SSE incrementais (o chunk pode cortar no meio de uma linha). */
export async function* linhasSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      for (;;) {
        const corte = buffer.indexOf('\n');
        if (corte < 0) break;
        const linha = buffer.slice(0, corte);
        buffer = buffer.slice(corte + 1);
        yield linha.endsWith('\r') ? linha.slice(0, -1) : linha;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) yield buffer.trim();
  } finally {
    reader.releaseLock();
  }
}
