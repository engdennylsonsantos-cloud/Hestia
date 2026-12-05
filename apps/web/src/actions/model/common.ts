/**
 * Auxiliares das ações de modelagem central (docs/ia/PLANO.md §5, frente a4).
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
import { ringArea, type Vec2 } from '@hestia/geom';
import type { Level, Project } from '@hestia/model';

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

export function booleano(valor: JsonValue | undefined, campo: string, padrao: boolean): boolean {
  if (valor === undefined) return padrao;
  if (typeof valor !== 'boolean') throw new ActionError('invalid_params', `"${campo}" deve ser booleano`);
  return valor;
}

export function objeto(valor: JsonValue | undefined, campo: string): JsonObject {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new ActionError('invalid_params', `"${campo}" deve ser um objeto`);
  }
  return valor as JsonObject;
}

export interface Ponto {
  readonly x: number;
  readonly y: number;
}

export function ponto(valor: JsonValue | undefined, campo: string): Ponto {
  const entrada = objeto(valor, campo);
  return { x: numero(entrada.x, `${campo}.x`), y: numero(entrada.y, `${campo}.y`) };
}

const MESMO_PONTO = 1e-9;

function iguais(a: Ponto, b: Ponto): boolean {
  return Math.abs(a.x - b.x) <= MESMO_PONTO && Math.abs(a.y - b.y) <= MESMO_PONTO;
}

/**
 * Contorno de piso/laje/forro/telhado/ambiente. O modelo guarda o anel SEM repetir o primeiro ponto no fim; se o
 * chamador repetir, o ponto final é descartado. Exige pelo menos 3 vértices, sem segmentos nulos e com área.
 */
export function contorno(valor: JsonValue | undefined, campo = 'contorno'): Vec2[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', `"${campo}" deve ser uma lista de pontos`);
  if (valor.length < 3) {
    throw new ActionError('invalid_params', `"${campo}" precisa de pelo menos 3 pontos`, { pontos: valor.length });
  }
  const pontos = valor.map((item, i) => ponto(item, `${campo}[${i}]`));
  const ultimo = pontos[pontos.length - 1];
  if (ultimo && pontos.length > 3 && iguais(pontos[0]!, ultimo)) pontos.pop();
  if (pontos.length < 3) {
    throw new ActionError('invalid_params', `"${campo}" precisa de pelo menos 3 pontos distintos`);
  }
  for (let i = 0; i < pontos.length; i++) {
    const proximo = pontos[(i + 1) % pontos.length]!;
    if (iguais(pontos[i]!, proximo)) {
      throw new ActionError('invalid_params', `"${campo}" tem pontos repetidos em sequência (índice ${i})`);
    }
  }
  if (Math.abs(ringArea(pontos)) <= MESMO_PONTO) {
    throw new ActionError('invalid_params', `"${campo}" não delimita uma área`);
  }
  return pontos;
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

export const CONTORNO_SCHEMA: ParamSchema = {
  type: 'array',
  description: {
    pt: 'Vértices do contorno em planta (m), sem repetir o primeiro ponto no fim.',
    en: 'Boundary vertices in plan (m), without repeating the first point at the end.',
  },
  items: PONTO_SCHEMA,
  minItems: 3,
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

/**
 * Id do tipo pedido, ou o padrão do projeto (primeiro tipo do mapa) quando ausente. Tipo inexistente é recusado:
 * o comando falharia no ensaio de qualquer jeito, mas aqui a mensagem diz qual campo errou.
 */
export function tipoDe(
  tipos: Readonly<Record<string, unknown>>,
  valor: JsonValue | undefined,
  campo: string,
  rotulo: string,
): string {
  const padrao = Object.keys(tipos)[0];
  const id = valor === undefined ? padrao : texto(valor, campo);
  if (!id) {
    throw new ActionError('invalid_params', `informe "${campo}": o projeto não tem ${rotulo} padrão`, { [campo]: '' });
  }
  if (!Object.prototype.hasOwnProperty.call(tipos, id)) inexistente(rotulo, campo, id);
  return id;
}
