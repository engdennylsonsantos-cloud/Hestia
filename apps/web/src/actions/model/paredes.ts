/**
 * Ações de parede (docs/ia/PLANO.md §5, frente a4): criar e editar.
 *
 * A criação devolve `addWall` completo (todos os campos do `Wall`; `order` é atribuído pelo comando) e a edição devolve
 * `updateElements` com um patch de campos seguros. Nada é aplicado aqui.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  makeWall,
  wallConflict,
  wallTopIssue,
  type LocationLine,
  type Project,
  type Wall,
} from '@hestia/model';
import {
  PONTO_SCHEMA,
  booleano,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  texto,
  tipoDe,
  type Ponto,
} from './common.ts';

const LOCATION_LINES: readonly LocationLine[] = [
  'wallCenter',
  'coreCenter',
  'finishExterior',
  'finishInterior',
  'coreExterior',
  'coreInterior',
];

const PARAMS_CRIAR: ParamSchema = {
  type: 'object',
  properties: {
    a: { ...PONTO_SCHEMA, description: { pt: 'Início do eixo da parede.', en: 'Start of the wall axis.' } },
    b: { ...PONTO_SCHEMA, description: { pt: 'Fim do eixo da parede.', en: 'End of the wall axis.' } },
    levelId: { type: 'string', minLength: 1 },
    typeId: { type: 'string', minLength: 1, description: { pt: 'Tipo de parede; ausente = padrão do projeto.', en: 'Wall type; absent = project default.' } },
    height: { type: 'number', minimum: 0.1, maximum: 20 },
    baseOffset: { type: 'number', minimum: -100, maximum: 100 },
    topLevelId: { type: 'string', minLength: 1 },
    topOffset: { type: 'number', minimum: -100, maximum: 100 },
  },
  required: ['a', 'b', 'levelId'],
  additionalProperties: false,
};

const PARAMS_EDITAR: ParamSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', minLength: 1 },
    patch: {
      type: 'object',
      properties: {
        typeId: { type: 'string', minLength: 1 },
        height: { type: 'number', minimum: 0.1, maximum: 20 },
        baseOffset: { type: 'number', minimum: -100, maximum: 100 },
        /** Vazio solta o topo do nível (volta a usar `height`). */
        topLevelId: { type: 'string' },
        topOffset: { type: 'number', minimum: -100, maximum: 100 },
        mark: { type: 'string', maxLength: 200 },
        comments: { type: 'string', maxLength: 2000 },
        a: PONTO_SCHEMA,
        b: PONTO_SCHEMA,
        flipped: { type: 'boolean' },
        sag: { type: 'number', minimum: -1000, maximum: 1000 },
        tilt: { type: 'number', minimum: -60, maximum: 60 },
        locationLine: { type: 'string', enum: [...LOCATION_LINES] },
        attachBottomToFloor: { type: 'boolean' },
        attachTopToFloor: { type: 'boolean' },
        attachTopToRoof: { type: 'boolean' },
        noJoinStart: { type: 'boolean' },
        noJoinEnd: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  required: ['id', 'patch'],
  additionalProperties: false,
};

function comprimento(a: Ponto, b: Ponto): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Valida o nível do topo e devolve o id (ou `null` quando ausente). */
function topoDe(p: Project, valor: JsonValue | undefined, campo: string): string | null {
  if (valor === undefined) return null;
  const id = texto(valor, campo);
  if (id === '') return null;
  if (!p.levels.some((l) => l.id === id)) {
    throw new ActionError('not_found', `nível do topo inexistente: "${id}"`, { [campo]: id });
  }
  return id;
}

function criarParede(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.wallTypes, params.typeId, 'typeId', 'tipo de parede');
  const a = ponto(params.a, 'a');
  const b = ponto(params.b, 'b');
  if (comprimento(a, b) < 1e-6) {
    throw new ActionError('invalid_params', '"a" e "b" não podem coincidir');
  }
  const topLevelId = topoDe(p, params.topLevelId, 'topLevelId');
  const height = numeroOpcional(params.height, 'height') ?? p.defaults.wallHeight;
  const baseOffset = numeroOpcional(params.baseOffset, 'baseOffset') ?? 0;
  const topOffset = numeroOpcional(params.topOffset, 'topOffset') ?? 0;
  const wall = makeWall({
    id: ctx.newId('w'),
    typeId,
    levelId: nivel.id,
    a,
    b,
    height,
    baseOffset,
    topLevelId,
    topOffset,
  });
  // Regras da ferramenta da 0.2.8: topo na base ou abaixo dela vira parede de 1 cm em silêncio, e parede por cima de outra
  // (eixos e faixas de cota sobrepostos) duplica a geometria. A ação recusa os dois com o motivo.
  const topo = wallTopIssue(p, wall);
  if (topo) {
    throw new ActionError(
      'invalid_params',
      topo === 'level-missing'
        ? `nível do topo inexistente: "${topLevelId ?? ''}"`
        : 'o topo da parede ficaria na base ou abaixo dela: aumente "height"/"topOffset" ou use um nível de topo mais alto',
      { issue: topo, height, baseOffset, topLevelId, topOffset },
    );
  }
  const conflito = wallConflict(p, wall);
  if (conflito) {
    throw new ActionError('invalid_params', `a parede ficaria sobre a parede "${conflito.wall.id}" (mesmo eixo e mesma altura)`, {
      conflictWallId: conflito.wall.id,
      overlap: conflito.overlap.length,
    });
  }
  return { commands: [{ type: 'addWall', wall }], result: { id: wall.id } };
}

function editarParede(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p = lerProjeto(ctx);
  const id = texto(params.id, 'id');
  const atual = p.elements[id];
  if (!atual || atual.kind !== 'wall') {
    throw new ActionError('not_found', `parede inexistente: "${id}"`, { id });
  }
  if (typeof params.patch !== 'object' || params.patch === null || Array.isArray(params.patch)) {
    throw new ActionError('invalid_params', '"patch" deve ser um objeto');
  }
  const entrada = params.patch as Readonly<Record<string, JsonValue>>;
  const patch: Partial<Wall> = {};
  if (entrada.typeId !== undefined) {
    patch.typeId = tipoDe(p.wallTypes, entrada.typeId, 'patch.typeId', 'tipo de parede');
  }
  if (entrada.height !== undefined) patch.height = numeroOpcional(entrada.height, 'patch.height');
  if (entrada.baseOffset !== undefined) patch.baseOffset = numeroOpcional(entrada.baseOffset, 'patch.baseOffset');
  if (entrada.topOffset !== undefined) patch.topOffset = numeroOpcional(entrada.topOffset, 'patch.topOffset');
  if (entrada.topLevelId !== undefined) patch.topLevelId = topoDe(p, entrada.topLevelId, 'patch.topLevelId');
  if (entrada.mark !== undefined) patch.mark = texto(entrada.mark, 'patch.mark');
  if (entrada.comments !== undefined) patch.comments = texto(entrada.comments, 'patch.comments');
  if (entrada.a !== undefined) patch.a = ponto(entrada.a, 'patch.a');
  if (entrada.b !== undefined) patch.b = ponto(entrada.b, 'patch.b');
  if (entrada.flipped !== undefined) patch.flipped = booleano(entrada.flipped, 'patch.flipped', false);
  if (entrada.sag !== undefined) patch.sag = numeroOpcional(entrada.sag, 'patch.sag');
  if (entrada.tilt !== undefined) patch.tilt = numeroOpcional(entrada.tilt, 'patch.tilt');
  if (entrada.locationLine !== undefined) {
    const linha = texto(entrada.locationLine, 'patch.locationLine');
    if (!(LOCATION_LINES as readonly string[]).includes(linha)) {
      throw new ActionError('invalid_params', `"patch.locationLine" inválido: "${linha}"`);
    }
    patch.locationLine = linha as LocationLine;
  }
  if (entrada.attachBottomToFloor !== undefined) {
    patch.attachBottomToFloor = booleano(entrada.attachBottomToFloor, 'patch.attachBottomToFloor', false);
  }
  if (entrada.attachTopToFloor !== undefined) {
    patch.attachTopToFloor = booleano(entrada.attachTopToFloor, 'patch.attachTopToFloor', false);
  }
  if (entrada.attachTopToRoof !== undefined) {
    patch.attachTopToRoof = booleano(entrada.attachTopToRoof, 'patch.attachTopToRoof', false);
  }
  if (entrada.noJoinStart !== undefined) patch.noJoinStart = booleano(entrada.noJoinStart, 'patch.noJoinStart', false);
  if (entrada.noJoinEnd !== undefined) patch.noJoinEnd = booleano(entrada.noJoinEnd, 'patch.noJoinEnd', false);
  if (Object.keys(patch).length === 0) {
    throw new ActionError('invalid_params', '"patch" não pode ser vazio');
  }
  const aFinal = patch.a ?? atual.a;
  const bFinal = patch.b ?? atual.b;
  if (comprimento(aFinal, bFinal) < 1e-6) {
    throw new ActionError('invalid_params', 'a parede ficaria sem comprimento');
  }
  return {
    commands: [{ type: 'updateElements', ids: [id], patch }],
    result: { id, changed: Object.keys(patch) },
  };
}

/** Ações de parede registradas no host. */
export const wallActions: readonly ActionDef[] = [
  {
    id: 'parede.criar',
    group: 'model',
    title: { pt: 'Criar parede', en: 'Create wall' },
    description: {
      pt: 'Cria uma parede reta entre dois pontos, no nível e no tipo pedidos (padrões do projeto quando ausentes).',
      en: 'Creates a straight wall between two points, on the requested level and type (project defaults when absent).',
    },
    params: PARAMS_CRIAR,
    headless: true,
    mutates: true,
    run: criarParede,
  },
  {
    id: 'parede.editar',
    group: 'model',
    title: { pt: 'Editar parede', en: 'Edit wall' },
    description: {
      pt: 'Altera campos seguros da parede (tipo, alturas, pontas, marca e vínculos); não aceita id, kind nem order.',
      en: 'Changes safe wall fields (type, heights, ends, mark and attachments); id, kind and order are refused.',
    },
    params: PARAMS_EDITAR,
    headless: true,
    mutates: true,
    run: editarParede,
  },
];
