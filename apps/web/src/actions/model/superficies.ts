/**
 * Ações de superfícies horizontais (docs/ia/PLANO.md §5, frente a4): piso, laje e forro.
 *
 * Cada uma devolve o comando de criação com as camadas do TIPO (o elemento guarda `typeId`; as camadas vivem no tipo).
 * O contorno é um anel fechado em planta, sem repetir o primeiro ponto no fim.
 */

import { type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  makeCeiling,
  makeFloor,
  makeSlab,
  type Project,
} from '@hestia/model';
import {
  CONTORNO_SCHEMA,
  contorno,
  lerProjeto,
  nivelDe,
  tipoDe,
} from './common.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    contorno: CONTORNO_SCHEMA,
    typeId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Tipo da superfície; ausente = primeiro tipo do projeto.', en: 'Surface type; absent = first project type.' },
    },
  },
  required: ['levelId', 'contorno'],
  additionalProperties: false,
};

function criarPiso(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.floorTypes, params.typeId, 'typeId', 'tipo de piso');
  const floor = makeFloor({ id: ctx.newId('fl'), typeId, levelId: nivel.id, boundary: contorno(params.contorno) });
  return { commands: [{ type: 'addFloor', floor }], result: { id: floor.id } };
}

function criarLaje(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.slabTypes, params.typeId, 'typeId', 'tipo de laje');
  const slab = makeSlab({ id: ctx.newId('sl'), typeId, levelId: nivel.id, boundary: contorno(params.contorno) });
  return { commands: [{ type: 'addSlab', slab }], result: { id: slab.id } };
}

function criarForro(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.ceilingTypes, params.typeId, 'typeId', 'tipo de forro');
  const ceiling = makeCeiling({ id: ctx.newId('cl'), typeId, levelId: nivel.id, boundary: contorno(params.contorno) });
  return { commands: [{ type: 'addCeiling', ceiling }], result: { id: ceiling.id } };
}

/** Ações de piso, laje e forro registradas no host. */
export const surfaceActions: readonly ActionDef[] = [
  {
    id: 'piso.criar',
    group: 'model',
    title: { pt: 'Criar piso', en: 'Create floor' },
    description: {
      pt: 'Cria um piso no nível pedido, com as camadas do tipo e o contorno informado.',
      en: 'Creates a floor on the requested level, with the type layers and the given boundary.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarPiso,
  },
  {
    id: 'laje.criar',
    group: 'model',
    title: { pt: 'Criar laje', en: 'Create slab' },
    description: {
      pt: 'Cria uma laje no nível pedido, com as camadas do tipo e o contorno informado.',
      en: 'Creates a slab on the requested level, with the type layers and the given boundary.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarLaje,
  },
  {
    id: 'forro.criar',
    group: 'model',
    title: { pt: 'Criar forro', en: 'Create ceiling' },
    description: {
      pt: 'Cria um forro no nível pedido; o pé-direito padrão é o do modelo (2,60 m acima do nível).',
      en: 'Creates a ceiling on the requested level; the default height is the model default (2.60 m above the level).',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarForro,
  },
];
