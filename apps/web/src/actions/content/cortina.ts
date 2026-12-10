/**
 * Ações da parede cortina (docs/ia/PLANO.md §5, frente a3, item opcional).
 *
 * Só o caminho seguro: a parede precisa ser de família cortina e a posição/célula é validada pela resolução do modelo
 * (`resolucaoDe`). A ação devolve `addGridLine`/`setCellPanel`; geometria e normalização ficam com o comando do modelo.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue } from '@hestia/action-api';
import {
  curtainPanelTypesOf,
  formatQuantity,
  isCurtainType,
  isWall,
  resolucaoDe,
  unitsOf,
  type Project,
  type Wall,
} from '@hestia/model';
import {
  escolha,
  inteiroOpcional,
  lerProjeto,
  numero,
  texto,
} from './common.ts';

const EIXOS = ['u', 'v'] as const;
const TOL = 1e-6;

function cortinaDe(p: Project, valor: JsonValue | undefined, campo = 'wallId'): Wall {
  const id = texto(valor, campo);
  const parede = p.elements[id];
  if (!isWall(parede)) throw new ActionError('not_found', `parede inexistente: "${id}"`, { [campo]: id });
  if (!isCurtainType(p.wallTypes[parede.typeId])) {
    throw new ActionError('invalid_params', `a parede "${id}" não é de família cortina`, { [campo]: id });
  }
  return parede;
}

export const cortinaActions: readonly ActionDef[] = [
  {
    id: 'cortina.linha',
    group: 'content',
    title: { pt: 'Adicionar linha de grade', en: 'Add grid line' },
    description: {
      pt: 'Adiciona uma linha extra à grade de uma parede cortina.',
      en: 'Adds an extra line to a curtain wall grid.',
    },
    params: {
      type: 'object',
      properties: {
        wallId: { type: 'string', minLength: 1 },
        axis: { type: 'string', enum: [...EIXOS] },
        pos: { type: 'number', minimum: 0, maximum: 1000 },
      },
      required: ['wallId', 'axis', 'pos'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const parede = cortinaDe(p, params.wallId);
      const axis = escolha(params.axis, 'axis', EIXOS);
      const pos = numero(params.pos, 'pos');
      const { res } = resolucaoDe(p, parede.id, 'pt');
      const limite = axis === 'u' ? res.L : res.H;
      if (!(pos > TOL && pos < limite - TOL)) {
        throw new ActionError('invalid_params', `"pos" deve ficar dentro do vão (0 a ${formatQuantity(unitsOf(p), 'length', limite, { decimals: 3 })})`, {
          wallId: parede.id,
          axis,
          pos,
          limite,
        });
      }
      const id = ctx.newId('gl');
      return {
        commands: [{ type: 'addGridLine', wallId: parede.id, line: { id, axis, pos } }],
        result: { id, wallId: parede.id, axis, pos },
      };
    },
  },
  {
    id: 'cortina.painel',
    group: 'content',
    title: { pt: 'Definir painel da célula', en: 'Set cell panel' },
    description: {
      pt: 'Troca o painel de uma célula da grade da parede cortina.',
      en: 'Changes the panel of one curtain wall grid cell.',
    },
    params: {
      type: 'object',
      properties: {
        wallId: { type: 'string', minLength: 1 },
        i: { type: 'number', minimum: 0, maximum: 10000 },
        j: { type: 'number', minimum: 0, maximum: 10000 },
        panelTypeId: { type: 'string', minLength: 1 },
      },
      required: ['wallId', 'i', 'j', 'panelTypeId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const parede = cortinaDe(p, params.wallId);
      const i = inteiroOpcional(params.i, 'i');
      const j = inteiroOpcional(params.j, 'j');
      if (i === undefined || j === undefined) {
        throw new ActionError('invalid_params', '"i" e "j" precisam ser inteiros');
      }
      const panelTypeId = texto(params.panelTypeId, 'panelTypeId');
      if (!curtainPanelTypesOf(p)[panelTypeId]) {
        throw new ActionError('not_found', `tipo de painel inexistente: "${panelTypeId}"`, { panelTypeId });
      }
      const { res } = resolucaoDe(p, parede.id, 'pt');
      if (i >= res.nu || j >= res.nv) {
        throw new ActionError('invalid_params', `célula (${i}, ${j}) fora da grade ${res.nu}×${res.nv}`, {
          wallId: parede.id,
          i,
          j,
          nu: res.nu,
          nv: res.nv,
        });
      }
      return {
        commands: [{ type: 'setCellPanel', wallId: parede.id, i, j, panelTypeId }],
        result: { wallId: parede.id, i, j, panelTypeId },
      };
    },
  },
];
