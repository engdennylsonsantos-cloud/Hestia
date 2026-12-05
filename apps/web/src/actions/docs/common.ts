/**
 * Auxiliares das ações de documentação (docs/ia/PLANO.md §5, frente a2).
 *
 * Só leitura do projeto e validação de parâmetros: nada aqui abre diálogo, toca em `editor`/`useUi` ou aplica comando.
 * As ações devolvem `commands` e o host faz o ensaio, a prévia e a escrita atômica.
 */

import {
  ActionError,
  type ActionContext,
  type JsonValue,
  type ParamSchema,
} from '@hestia/action-api';
import {
  areaPlanOf,
  sheetOf,
  type AreaPlan,
  type Level,
  type Project,
  type SectionView,
  type Sheet,
} from '@hestia/model';

/** Recorte do projeto que estas ações leem; o host entrega o projeto como dado opaco. */
export function lerProjeto(ctx: ActionContext): Project {
  return ctx.read() as unknown as Project;
}

type JsonObject = Readonly<Record<string, JsonValue>>;

export function texto(valor: JsonValue | undefined, campo: string): string {
  if (typeof valor !== 'string') throw new ActionError('invalid_params', `"${campo}" deve ser texto`);
  return valor;
}

export function textoOpcional(valor: JsonValue | undefined, campo: string): string | undefined {
  return valor === undefined ? undefined : texto(valor, campo);
}

export function numero(valor: JsonValue | undefined, campo: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new ActionError('invalid_params', `"${campo}" deve ser um número finito`);
  }
  return valor;
}

export function numeroOpcional(valor: JsonValue | undefined, campo: string): number | undefined {
  return valor === undefined ? undefined : numero(valor, campo);
}

export function booleano(valor: JsonValue | undefined, campo: string, padrao: boolean): boolean {
  if (valor === undefined) return padrao;
  if (typeof valor !== 'boolean') throw new ActionError('invalid_params', `"${campo}" deve ser booleano`);
  return valor;
}

export function objeto(valor: JsonValue | undefined, campo: string): JsonObject {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new ActionError('invalid_params', `"${campo}" deve ser um objeto`);
  }
  return valor;
}

export function emLista<U extends string>(valor: string, lista: readonly U[]): valor is U {
  return (lista as readonly string[]).includes(valor);
}

export function escolha<U extends string>(valor: JsonValue | undefined, campo: string, lista: readonly U[]): U {
  const entrada = texto(valor, campo);
  if (!emLista(entrada, lista)) throw new ActionError('invalid_params', `"${campo}" inválido: "${entrada}"`);
  return entrada;
}

/** Lista de strings restrita a um vocabulário (campos de etiqueta, por exemplo). */
export function textos(
  valor: JsonValue | undefined,
  campo: string,
  permitidos: readonly string[],
): string[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', `"${campo}" deve ser uma lista de texto`);
  return valor.map((item, i) => {
    if (typeof item !== 'string' || !permitidos.includes(item)) {
      throw new ActionError('invalid_params', `"${campo}[${i}]" inválido: ${JSON.stringify(item)}`);
    }
    return item;
  });
}

export interface Ponto {
  readonly x: number;
  readonly y: number;
}

export function ponto(valor: JsonValue | undefined, campo: string): Ponto {
  const entrada = objeto(valor, campo);
  return { x: numero(entrada.x, `${campo}.x`), y: numero(entrada.y, `${campo}.y`) };
}

/** Lista de pontos (chamadas de texto, por exemplo). */
export function pontos(valor: JsonValue | undefined, campo: string): Ponto[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', `"${campo}" deve ser uma lista de pontos`);
  return valor.map((item, i) => ponto(item, `${campo}[${i}]`));
}

export function tamanho(valor: JsonValue | undefined, campo: string): { w: number; h: number } {
  const entrada = objeto(valor, campo);
  const w = numero(entrada.w, `${campo}.w`);
  const h = numero(entrada.h, `${campo}.h`);
  if (w <= 0 || h <= 0) throw new ActionError('invalid_params', `"${campo}" deve ter largura e altura positivas`);
  return { w, h };
}

export const PONTO_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
  },
  required: ['x', 'y'],
  additionalProperties: false,
};

export const TAMANHO_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    w: { type: 'number', minimum: 1 },
    h: { type: 'number', minimum: 1 },
  },
  required: ['w', 'h'],
  additionalProperties: false,
};

function inexistente(tipo: string, campo: string, id: string): never {
  throw new ActionError('not_found', `${tipo} inexistente: "${id}"`, { [campo]: id });
}

export function nivelDe(p: Project, valor: JsonValue | undefined, campo = 'levelId'): Level {
  const id = texto(valor, campo);
  const nivel = p.levels.find((l) => l.id === id);
  if (!nivel) inexistente('nível', campo, id);
  return nivel;
}

export function planoDe(p: Project, valor: JsonValue | undefined, campo = 'planId'): AreaPlan {
  const id = texto(valor, campo);
  const plano = areaPlanOf(p, id);
  if (!plano) inexistente('planta de área', campo, id);
  return plano;
}

export function secaoDe(p: Project, valor: JsonValue | undefined, campo = 'sectionId'): SectionView {
  const id = texto(valor, campo);
  const secao = p.views.find((v) => v.id === id);
  if (!secao) inexistente('vista de corte', campo, id);
  return secao;
}

export function pranchaDe(p: Project, valor: JsonValue | undefined, campo = 'sheetId'): Sheet {
  const id = texto(valor, campo);
  const prancha = sheetOf(p, id);
  if (!prancha) inexistente('prancha', campo, id);
  return prancha;
}

/** Data de hoje em ISO (AAAA-MM-DD), usada no carimbo quando o chamador não informa outra. */
export const hojeIso = (): string => new Date().toISOString().slice(0, 10);
