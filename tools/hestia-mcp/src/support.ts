/** Apoio das tools MCP: leitura de argumentos, resultados, diff do ensaio e JSON Schema para o cliente. */

import { ActionError, type JsonValue, type ParamSchema } from '../../../packages/action-api/src/types.ts';
import type { Rehearsal } from './host.ts';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toText(value: unknown): string {
  return typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? 'null');
}

export interface ToolContentText {
  readonly type: 'text';
  readonly text: string;
}
export interface ToolContentImage {
  readonly type: 'image';
  readonly data: string;
  readonly mimeType: string;
}
export type ToolContent = ToolContentText | ToolContentImage;

export interface ToolResult {
  readonly content: readonly ToolContent[];
  readonly structuredContent?: unknown;
  readonly isError?: boolean;
}

export function textResult(data: unknown): ToolResult {
  return { content: [{ type: 'text', text: toText(data) }], structuredContent: data };
}

export function toolError(erro: ActionError): ToolResult {
  const corpo = {
    error: { code: erro.code, message: erro.message, ...(erro.details ? { details: erro.details } : {}) },
  };
  return { isError: true, content: [{ type: 'text', text: toText(corpo) }], structuredContent: corpo };
}

export function texto(args: Readonly<Record<string, JsonValue>>, chave: string): string {
  const valor = args[chave];
  if (typeof valor !== 'string') throw new ActionError('invalid_params', `"${chave}" deve ser texto`);
  return valor;
}

export function numero(args: Readonly<Record<string, JsonValue>>, chave: string): number {
  const valor = args[chave];
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new ActionError('invalid_params', `"${chave}" deve ser número`);
  }
  return valor;
}

export function inteiro(args: Readonly<Record<string, JsonValue>>, chave: string): number {
  const valor = numero(args, chave);
  if (!Number.isInteger(valor)) throw new ActionError('invalid_params', `"${chave}" deve ser inteiro`);
  return valor;
}

export function booleano(args: Readonly<Record<string, JsonValue>>, chave: string): boolean {
  const valor = args[chave];
  if (typeof valor !== 'boolean') throw new ActionError('invalid_params', `"${chave}" deve ser booleano`);
  return valor;
}

export function boolOpcional(args: Readonly<Record<string, JsonValue>>, chave: string, padrao: boolean): boolean {
  return args[chave] === undefined ? padrao : booleano(args, chave);
}

export function objetoOpcional(
  args: Readonly<Record<string, JsonValue>>,
  chave: string,
): Readonly<Record<string, JsonValue>> {
  const valor = args[chave];
  if (valor === undefined) return {};
  if (!isRecord(valor)) throw new ActionError('invalid_params', `"${chave}" deve ser objeto`);
  return valor as unknown as Readonly<Record<string, JsonValue>>;
}

export function listaTexto(args: Readonly<Record<string, JsonValue>>, chave: string): string[] {
  const valor = args[chave];
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', `"${chave}" deve ser lista de textos`);
  return valor.filter((item): item is string => typeof item === 'string');
}

/** Diff do ensaio: contagens do host + ids tocados, sem inventar estado. */
export interface ProposalDiff {
  readonly created: number;
  readonly changed: number;
  readonly deleted: number;
  readonly commands: number;
  readonly touched: readonly string[];
}

export function diffOf(commands: readonly unknown[], rehearsal: Rehearsal): ProposalDiff {
  const touched: string[] = [];
  for (const bruto of commands) {
    if (!isRecord(bruto)) continue;
    const nivel = isRecord(bruto.level) ? bruto.level : undefined;
    const parede = isRecord(bruto.wall) ? bruto.wall : undefined;
    const id = typeof nivel?.id === 'string' ? nivel.id : typeof parede?.id === 'string' ? parede.id : undefined;
    if (id) touched.push(id);
    for (const item of Array.isArray(bruto.ids) ? bruto.ids : []) {
      if (typeof item === 'string') touched.push(item);
    }
  }
  return {
    created: rehearsal.created,
    changed: rehearsal.changed,
    deleted: rehearsal.deleted,
    commands: commands.length,
    touched,
  };
}

export const objeto = (
  properties: Readonly<Record<string, ParamSchema>>,
  required: readonly string[] = [],
): ParamSchema => ({ type: 'object', properties, required, additionalProperties: false });

export const textoParam = (description: string): ParamSchema => ({ type: 'string', description });
export const numeroParam = (description: string): ParamSchema => ({ type: 'number', description });
export const boolParam = (description: string): ParamSchema => ({ type: 'boolean', description });

/** Converte o subconjunto aceito em JSON Schema para o MCP (descrição bilíngue vira pt). */
export function toJsonSchema(schema: ParamSchema): Record<string, unknown> {
  const saida: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(schema)) {
    if (chave === 'description') {
      saida.description =
        typeof valor === 'string'
          ? valor
          : isRecord(valor) && typeof valor.pt === 'string'
            ? valor.pt
            : undefined;
      continue;
    }
    if (chave === 'properties' && isRecord(valor)) {
      saida.properties = Object.fromEntries(
        Object.entries(valor).map(([nome, sub]) => [nome, toJsonSchema(sub as ParamSchema)]),
      );
      continue;
    }
    if (chave === 'items' && isRecord(valor)) {
      saida.items = toJsonSchema(valor as ParamSchema);
      continue;
    }
    saida[chave] = valor;
  }
  return saida;
}
