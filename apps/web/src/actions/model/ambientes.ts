/**
 * Ação de ambiente (docs/ia/PLANO.md §5, frente a4).
 *
 * O ambiente NÃO guarda contorno: o modelo grava um ponto interior e o motor DERIVA contorno, área e volume do
 * circuito de paredes que contém o ponto (`Room` em `packages/model/src/types.ts`). Por isso a ação recebe o contorno
 * desejado apenas para escolher um ponto interior e validar a forma; o comando é `addRoom`, como no app.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import { makeRoom, type Project, type Room } from '@hestia/model';
import { interiorPoint, nextRoomNumber } from '@hestia/tools';
import {
  CONTORNO_SCHEMA,
  contorno,
  lerProjeto,
  nivelDe,
  texto,
} from './common.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    nome: { type: 'string', minLength: 1, maxLength: 200 },
    contorno: CONTORNO_SCHEMA,
  },
  required: ['levelId', 'nome', 'contorno'],
  additionalProperties: false,
};

function criarAmbiente(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const nome = texto(params.nome, 'nome').trim();
  if (!nome) throw new ActionError('invalid_params', '"nome" não pode ser vazio');
  const boundary = contorno(params.contorno);
  const point = interiorPoint([boundary]);
  if (!point) {
    throw new ActionError('invalid_params', '"contorno" não tem ponto interior (forma degenerada)', { levelId: nivel.id });
  }
  const room: Omit<Room, 'order'> = makeRoom({
    id: ctx.newId('rm'),
    levelId: nivel.id,
    name: nome,
    number: String(nextRoomNumber(p, nivel.id)),
    point,
  });
  return {
    commands: [{ type: 'addRoom', room }],
    result: { id: room.id, number: room.number, point: { x: point.x, y: point.y } },
  };
}

/** Ações de ambiente registradas no host. */
export const roomActions: readonly ActionDef[] = [
  {
    id: 'ambiente.criar',
    group: 'model',
    title: { pt: 'Criar ambiente', en: 'Create room' },
    description: {
      pt: 'Cria um ambiente no nível com um ponto interior derivado do contorno; o contorno e a área são derivados do circuito de paredes.',
      en: 'Creates a room on the level with an interior point derived from the boundary; boundary and area are derived from the wall loop.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarAmbiente,
  },
];
