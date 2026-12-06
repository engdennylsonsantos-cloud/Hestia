/**
 * Uma rodada do loop de ferramentas do chat: lê o SSE, acumula `tool_calls` por índice e executa cada chamada.
 *
 * O texto continua streamando como `delta`; cada chamada vira `tool` (running → done/error) e devolve uma mensagem
 * `tool` pequena para o modelo. Cancelar e o teto de caracteres valem também aqui (os argumentos contam no total).
 */

import { randomBytes } from 'node:crypto';
import { CHAT_LIMITS, type ChatEvent } from '../../../packages/action-api/src/chat.ts';
import { ActionError } from '../../../packages/action-api/src/types.ts';
import { CHAT_TOOL_RESULT_MAX, type ChatToolExecutor } from './chatTools.ts';
import { lerEventoSse, linhasSse, type RawToolCallDelta } from './chatWire.ts';

const MAX_TOOL_DETAIL = 160;

export interface FerramentaAcumulada {
  readonly id: string;
  readonly nome: string;
  readonly argumentos: string;
}

export interface SessaoTurno {
  readonly threadId: string;
  readonly controller: AbortController;
  readonly emit: (event: ChatEvent) => void;
  /** Caracteres já emitidos (texto + argumentos de ferramenta). */
  readonly total: { chars: number; /** Já saiu texto em alguma rodada deste pedido (a próxima começa em novo parágrafo). */ emitiuTexto?: boolean };
}

export type RodadaTurno =
  | {
      readonly tipo: 'ok';
      readonly texto: string;
      readonly chamadas: readonly FerramentaAcumulada[];
      readonly paralelo: boolean;
    }
  | { readonly tipo: 'parado' }
  | { readonly tipo: 'erro'; readonly mensagem: string };

function limitarTexto(texto: string, max: number): string {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

function serializar(valor: unknown): string {
  if (valor === undefined) return 'null';
  try {
    return JSON.stringify(valor) ?? 'null';
  } catch {
    return JSON.stringify({ error: 'resultado da ferramenta não é serializável' });
  }
}

/** O executor devolve `{detail, result}`; outros formatos são enviados inteiros ao modelo. */
function detalheDe(valor: unknown): string | undefined {
  if (typeof valor === 'object' && valor !== null && !Array.isArray(valor)) {
    const detalhe = (valor as Record<string, unknown>).detail;
    if (typeof detalhe === 'string') return limitarTexto(detalhe, MAX_TOOL_DETAIL);
  }
  return undefined;
}

function acumular(
  mapa: Map<number, FerramentaAcumulada>,
  ordem: number[],
  delta: RawToolCallDelta,
): void {
  const atual = mapa.get(delta.index) ?? { id: '', nome: '', argumentos: '' };
  if (!mapa.has(delta.index)) ordem.push(delta.index);
  mapa.set(delta.index, {
    id: atual.id + (delta.id ?? ''),
    nome: atual.nome + (delta.name ?? ''),
    argumentos: atual.argumentos + (delta.arguments ?? ''),
  });
}

function argsDaChamada(bruto: string): unknown {
  const texto = bruto.trim();
  if (!texto) return {};
  try {
    return JSON.parse(texto);
  } catch {
    throw new ActionError('invalid_params', 'os argumentos da ferramenta não são JSON válido');
  }
}

/** Consome o SSE de uma rodada. `paralelo` é devolvido para o serviço manter a decisão do provedor. */
export async function consumirTurno(
  body: ReadableStream<Uint8Array>,
  sessao: SessaoTurno,
  paralelo: boolean,
): Promise<RodadaTurno> {
  const mapa = new Map<number, FerramentaAcumulada>();
  const ordem: number[] = [];
  let texto = '';
  const encerrarNoTeto = (): RodadaTurno => {
    sessao.emit({ type: 'done', threadId: sessao.threadId });
    sessao.controller.abort();
    return { tipo: 'parado' };
  };
  let abriuTexto = false;
  try {
    for await (const linha of linhasSse(body)) {
      if (!linha.startsWith('data:')) continue;
      const dados = linha.slice(5).trim();
      if (!dados) continue;
      if (dados === '[DONE]') break;
      const evento = lerEventoSse(dados);
      if (evento.error !== undefined) return { tipo: 'erro', mensagem: evento.error };
      if (evento.text !== undefined) {
        const restante = CHAT_LIMITS.maxReplyChars - sessao.total.chars;
        if (restante <= 0) return encerrarNoTeto();
        const pedaco = evento.text.slice(0, restante);
        sessao.total.chars += pedaco.length;
        texto += pedaco;
        // O texto de cada rodada vem colado ao da anterior ("…mexer.Vou alargar…"): separa em parágrafos.
        const separador = !abriuTexto && sessao.total.emitiuTexto ? '\n\n' : '';
        abriuTexto = true;
        sessao.total.emitiuTexto = true;
        sessao.emit({ type: 'delta', threadId: sessao.threadId, text: separador + pedaco });
        if (sessao.total.chars >= CHAT_LIMITS.maxReplyChars) return encerrarNoTeto();
      }
      for (const delta of evento.toolCalls ?? []) {
        const custo = (delta.id?.length ?? 0) + (delta.name?.length ?? 0) + (delta.arguments?.length ?? 0);
        sessao.total.chars += custo;
        if (sessao.total.chars >= CHAT_LIMITS.maxReplyChars) return encerrarNoTeto();
        acumular(mapa, ordem, delta);
      }
    }
    const chamadas = ordem
      .map((indice) => mapa.get(indice))
      .filter((item): item is FerramentaAcumulada => item !== undefined)
      .map((item) => ({
        id: item.id || `call_${randomBytes(4).toString('hex')}`,
        nome: item.nome || 'desconhecida',
        argumentos: item.argumentos,
      }));
    return { tipo: 'ok', texto, chamadas, paralelo };
  } catch (erro) {
    if (sessao.controller.signal.aborted) return { tipo: 'parado' };
    return { tipo: 'erro', mensagem: erro instanceof Error ? erro.message : String(erro) };
  }
}

/** Executa uma chamada e devolve o conteúdo da mensagem `tool` (JSON pequeno, nunca a exceção crua). */
export async function executarFerramenta(
  executor: ChatToolExecutor,
  chamada: FerramentaAcumulada,
  sessao: SessaoTurno,
): Promise<string> {
  sessao.emit({
    type: 'tool',
    threadId: sessao.threadId,
    callId: chamada.id,
    name: chamada.nome,
    status: 'running',
  });
  try {
    const resultado = await executor(chamada.nome, argsDaChamada(chamada.argumentos));
    const detalhe = detalheDe(resultado);
    const conteudo = limitarTexto(serializar(resultado), CHAT_TOOL_RESULT_MAX);
    sessao.total.chars += conteudo.length;
    sessao.emit({
      type: 'tool',
      threadId: sessao.threadId,
      callId: chamada.id,
      name: chamada.nome,
      status: 'done',
      ...(detalhe === undefined ? {} : { detail: detalhe }),
    });
    return conteudo;
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    const conteudo = JSON.stringify({
      error: { message: limitarTexto(mensagem, CHAT_TOOL_RESULT_MAX - 64) },
    });
    sessao.total.chars += conteudo.length;
    sessao.emit({
      type: 'tool',
      threadId: sessao.threadId,
      callId: chamada.id,
      name: chamada.nome,
      status: 'error',
      detail: limitarTexto(mensagem, MAX_TOOL_DETAIL),
    });
    return conteudo;
  }
}
