/**
 * Auxiliares das ações de conteúdo (docs/ia/PLANO.md §5, frente a3).
 *
 * Só leitura do projeto e validação de parâmetros: nada aqui abre diálogo, toca em `editor`/`useUi` ou aplica comando.
 * As ações devolvem `commands` e o host faz o ensaio, a prévia e a escrita atômica.
 */

import { ActionError, type ActionContext, type JsonValue, type ParamSchema } from '@hestia/action-api';
import type { Id, Level, Project, Wall } from '@hestia/model';

/** Recorte do projeto que estas ações leem; o host entrega o projeto como dado opaco. */
export function lerProjeto(ctx: ActionContext): Project {
  return ctx.read() as unknown as Project;
}

export type JsonObject = Readonly<Record<string, JsonValue>>;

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

export function inteiroOpcional(valor: JsonValue | undefined, campo: string): number | undefined {
  const n = numeroOpcional(valor, campo);
  if (n === undefined) return undefined;
  if (!Number.isInteger(n)) throw new ActionError('invalid_params', `"${campo}" deve ser inteiro`);
  return n;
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

export interface Ponto {
  readonly x: number;
  readonly y: number;
}

export function ponto(valor: JsonValue | undefined, campo: string): Ponto {
  const entrada = objeto(valor, campo);
  return { x: numero(entrada.x, `${campo}.x`), y: numero(entrada.y, `${campo}.y`) };
}

export function pontos(valor: JsonValue | undefined, campo: string, minimo = 1): Ponto[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', `"${campo}" deve ser uma lista de pontos`);
  if (valor.length < minimo) {
    throw new ActionError('invalid_params', `"${campo}" precisa de ao menos ${minimo} ponto(s)`);
  }
  return valor.map((item, i) => ponto(item, `${campo}[${i}]`));
}

export function textos(valor: JsonValue | undefined, campo: string): string[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', `"${campo}" deve ser uma lista de texto`);
  return valor.map((item, i) => {
    const t = texto(item, `${campo}[${i}]`).trim();
    if (!t) throw new ActionError('invalid_params', `"${campo}[${i}]" não pode ser vazio`);
    return t;
  });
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

export function nivelDe(p: Project, valor: JsonValue | undefined, campo = 'levelId'): Level {
  const id = texto(valor, campo);
  const nivel = p.levels.find((l) => l.id === id);
  if (!nivel) throw new ActionError('not_found', `nível inexistente: "${id}"`, { [campo]: id });
  return nivel;
}

export function paredeDe(p: Project, valor: JsonValue | undefined, campo = 'wallId'): Wall {
  const id = texto(valor, campo);
  const elemento = p.elements[id];
  if (elemento?.kind !== 'wall') {
    throw new ActionError('not_found', `parede inexistente: "${id}"`, { [campo]: id });
  }
  return elemento;
}

/** Id de tipo existente no mapa, ou o primeiro do mapa quando o parâmetro não vem. */
export function tipoDe(
  mapa: Readonly<Record<Id, unknown>>,
  valor: JsonValue | undefined,
  campo: string,
  rotulo: string,
): Id {
  if (valor === undefined) {
    const primeiro = Object.keys(mapa)[0];
    if (!primeiro) throw new ActionError('invalid_params', `o projeto não tem ${rotulo}`);
    return primeiro;
  }
  const id = texto(valor, campo);
  if (!mapa[id]) throw new ActionError('not_found', `${rotulo} inexistente: "${id}"`, { [campo]: id });
  return id;
}

/** Distância entre dois pontos, sem depender do pacote de geometria. */
export function distancia(a: Ponto, b: Ponto): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
