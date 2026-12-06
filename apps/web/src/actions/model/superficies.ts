/**
 * Ações de superfícies horizontais (docs/ia/PLANO.md §5, frente a4): piso, laje e forro.
 *
 * Cada uma devolve o comando de criação com as camadas do TIPO (o elemento guarda `typeId`; as camadas vivem no tipo).
 * O contorno é um anel fechado em planta, sem repetir o primeiro ponto no fim.
 */

import { type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  floorTypeThickness,
  makeCeiling,
  makeFloor,
  makeSlab,
  type Project,
} from '@hestia/model';
import {
  AMBIENTE_ID_SCHEMA,
  CONTORNO_SCHEMA,
  MODO_CONTORNO_SCHEMA,
  lerProjeto,
  nivelDe,
  resolverContorno,
  tipoDe,
} from './common.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    contorno: CONTORNO_SCHEMA,
    modo: MODO_CONTORNO_SCHEMA,
    ambienteId: AMBIENTE_ID_SCHEMA,
    sobreLaje: {
      type: 'boolean',
      description: {
        pt:
          'Só piso: apoia o piso SOBRE a laje do nível (a face de baixo do piso fica na face de cima da laje, no nível). ' +
          'Use com um tipo de acabamento (ex.: ft_acab). Sem isso, piso e laje no mesmo nível se sobrepõem e o modelo avisa.',
        en: 'Floor only: rests the floor ON the level slab (floor bottom at the slab top, at the level). Use with a finish type (e.g. ft_acab).',
      },
    },
    typeId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Tipo da superfície; ausente = primeiro tipo do projeto.', en: 'Surface type; absent = first project type.' },
    },
  },
  required: ['levelId'],
  additionalProperties: false,
};

function criarPiso(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.floorTypes, params.typeId, 'typeId', 'tipo de piso');
  const c = resolverContorno(p, nivel, params);
  const sobreLaje = params.sobreLaje === true;
  const floor = makeFloor({
    id: ctx.newId('fl'),
    typeId,
    levelId: nivel.id,
    boundary: c.boundary,
    ...(sobreLaje ? { heightOffset: floorTypeThickness(p.floorTypes[typeId]!) } : {}),
    ...(c.holes.length ? { holes: c.holes } : {}),
    ...(c.outlineSource ? { outlineSource: c.outlineSource } : {}),
  });
  return { commands: [{ type: 'addFloor', floor }], result: { id: floor.id, ...c.info } };
}

function criarLaje(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.slabTypes, params.typeId, 'typeId', 'tipo de laje');
  const c = resolverContorno(p, nivel, params);
  const slab = makeSlab({
    id: ctx.newId('sl'),
    typeId,
    levelId: nivel.id,
    boundary: c.boundary,
    ...(c.holes.length ? { holes: c.holes } : {}),
    ...(c.outlineSource ? { outlineSource: c.outlineSource } : {}),
  });
  return { commands: [{ type: 'addSlab', slab }], result: { id: slab.id, ...c.info } };
}

function criarForro(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.ceilingTypes, params.typeId, 'typeId', 'tipo de forro');
  const c = resolverContorno(p, nivel, params);
  const ceiling = makeCeiling({
    id: ctx.newId('cl'),
    typeId,
    levelId: nivel.id,
    boundary: c.boundary,
    ...(c.holes.length ? { holes: c.holes } : {}),
    // Forro de um ambiente acompanha o ambiente (como o forro "No ambiente" do app).
    ...(params.modo === 'ambiente' && typeof params.ambienteId === 'string' ? { roomId: params.ambienteId } : {}),
  });
  return { commands: [{ type: 'addCeiling', ceiling }], result: { id: ceiling.id, ...c.info } };
}

/** Ações de piso, laje e forro registradas no host. */
export const surfaceActions: readonly ActionDef[] = [
  {
    id: 'piso.criar',
    group: 'model',
    title: { pt: 'Criar piso', en: 'Create floor' },
    description: {
      pt: 'Cria um piso no nível pedido, com as camadas do tipo. O contorno vem de "contorno" (pontos) ou das paredes: modo "ambiente" (face interna de um cômodo) ou "perimetro" (face externa da edificação).',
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
      pt: 'Cria uma laje no nível pedido, com as camadas do tipo. Prefira modo "perimetro" (face externa das paredes, acompanha as paredes) a digitar o contorno pelo eixo.',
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
