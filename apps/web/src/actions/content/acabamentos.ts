/**
 * Ações de acabamento e de parede inclinada (docs/ia/PLANO.md §5, frente a3).
 *
 * `face.pintar` valida a face disponível e o material e devolve `setFacePaint`; `parede.inclinar` valida as paredes e a
 * faixa de ±60° e devolve `setWallTilt`. Nenhuma aplica comando: o host ensaia, mostra a prévia e grava o lote.
 */

import { ActionError, type ActionDef, type ActionResult } from '@hestia/action-api';
import {
  WALL_TILT_MAX,
  availableFacesForElement,
  isFacePaintableElement,
  isWall,
  wallTiltIssue,
  type FaceLayerTarget,
  type FaceSlot,
} from '@hestia/model';
import {
  inteiroOpcional,
  lerProjeto,
  numero,
  texto,
  textos,
} from './common.ts';

export const acabamentoActions: readonly ActionDef[] = [
  {
    id: 'face.pintar',
    group: 'content',
    title: { pt: 'Pintar face', en: 'Paint face' },
    description: {
      pt: 'Aplica um material a uma face de parede, piso ou laje.',
      en: 'Applies a material to a wall, floor or slab face.',
    },
    params: {
      type: 'object',
      properties: {
        elementId: { type: 'string', minLength: 1 },
        face: {
          type: 'string',
          minLength: 1,
          description: {
            pt: 'Face disponível do elemento (sideExt, top, edge:0:2...).',
            en: 'Available element face (sideExt, top, edge:0:2...).',
          },
        },
        layer: {
          type: 'number',
          minimum: 0,
          description: {
            pt: 'Índice da camada; ausente = todas as camadas da face.',
            en: 'Layer index; absent = all layers of the face.',
          },
        },
        materialId: { type: 'string', minLength: 1 },
      },
      required: ['elementId', 'face', 'materialId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const elementId = texto(params.elementId, 'elementId');
      const elemento = p.elements[elementId];
      if (!elemento) throw new ActionError('not_found', `elemento inexistente: "${elementId}"`, { elementId });
      if (!isFacePaintableElement(elemento)) {
        throw new ActionError('invalid_params', `"${elementId}" não aceita pintura por face`, { elementId });
      }
      const face = texto(params.face, 'face');
      const disponiveis = availableFacesForElement(p, elemento).map((f) => f.face);
      if (!disponiveis.includes(face as FaceSlot)) {
        throw new ActionError('invalid_params', `face "${face}" não existe em "${elementId}"`, {
          elementId,
          face,
          faces: disponiveis,
        });
      }
      const camada = inteiroOpcional(params.layer, 'layer');
      const layer: FaceLayerTarget = camada ?? 'all';
      const materialId = texto(params.materialId, 'materialId');
      if (!p.materials[materialId]) {
        throw new ActionError('not_found', `material inexistente: "${materialId}"`, { materialId });
      }
      return {
        commands: [
          { type: 'setFacePaint', elementId, entry: { face: face as FaceSlot, layer, materialId } },
        ],
        result: { elementId, face, layer, materialId },
      };
    },
  },
  {
    id: 'parede.inclinar',
    group: 'content',
    title: { pt: 'Inclinar paredes', en: 'Tilt walls' },
    description: {
      pt: 'Inclina uma ou mais paredes em relação à vertical, em um único passo.',
      en: 'Tilts one or more walls from vertical in a single step.',
    },
    params: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          items: { type: 'string', minLength: 1 },
        },
        tilt: { type: 'number', minimum: -WALL_TILT_MAX, maximum: WALL_TILT_MAX },
      },
      required: ['ids', 'tilt'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const ids = [...new Set(textos(params.ids, 'ids'))];
      const tilt = numero(params.tilt, 'tilt');
      for (const id of ids) {
        const parede = p.elements[id];
        if (!isWall(parede)) {
          throw new ActionError('not_found', `parede inexistente: "${id}"`, { id });
        }
        const problema = wallTiltIssue(p, parede, tilt);
        if (problema) throw new ActionError('invalid_params', problema, { id, tilt });
      }
      return { commands: [{ type: 'setWallTilt', ids, tilt }], result: { ids, tilt } };
    },
  },
];
