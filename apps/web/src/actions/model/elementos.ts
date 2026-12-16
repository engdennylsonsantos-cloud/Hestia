/**
 * Ação de remoção de elementos (docs/ia/PLANO.md §5, frente a4): `deleteElements`.
 *
 * A remoção em cascata (aberturas da parede apagada, regiões do terreno etc.) é do próprio comando do modelo; aqui só
 * conferimos que os ids existem para devolver `not_found` antes do ensaio.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import type { Project } from '@hestia/model';
import { lerProjeto, texto } from './common.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    ids: {
      type: 'array',
      description: { pt: 'Ids dos elementos a apagar.', en: 'Element ids to delete.' },
      items: { type: 'string', minLength: 1 },
      minItems: 1,
      maxItems: 1000,
    },
  },
  required: ['ids'],
  additionalProperties: false,
};

function apagar(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  if (!Array.isArray(params.ids)) throw new ActionError('invalid_params', '"ids" deve ser uma lista de texto');
  const ids: string[] = [];
  params.ids.forEach((item, i) => {
    const id = texto(item, `ids[${i}]`);
    if (!p.elements[id]) throw new ActionError('not_found', `elemento inexistente: "${id}"`, { id });
    if (!ids.includes(id)) ids.push(id);
  });
  return { commands: [{ type: 'deleteElements', ids }], result: { ids, count: ids.length } };
}

/** Ações de remoção registradas no host. */
export const elementActions: readonly ActionDef[] = [
  {
    id: 'elemento.apagar',
    group: 'model',
    title: { pt: 'Apagar elementos', en: 'Delete elements' },
    description: {
      pt: 'Apaga os elementos pelo id, num só lote atômico; ids inexistentes recusam a chamada.',
      en: 'Deletes elements by id in one atomic batch; unknown ids refuse the call.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: apagar,
  },
];
