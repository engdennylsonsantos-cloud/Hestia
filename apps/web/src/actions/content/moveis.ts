/**
 * Ações de móveis da Biblioteca e móveis importados (docs/ia/PLANO.md §5, frente a3).
 *
 * `movel.inserir` aponta para um asset já existente em `Project.furniture` e devolve `addFurniture`; `movel.listar` é
 * consulta. Nada aqui importa arquivo nem grava no projeto: o host ensaia, mostra a prévia e aplica o lote.
 */

import { ActionError, type ActionDef, type ActionResult } from '@hestia/action-api';
import { isFurniture } from '@hestia/model';
import {
  booleano,
  lerProjeto,
  nivelDe,
  numero,
  numeroOpcional,
  textoOpcional,
} from './common.ts';

export const movelActions: readonly ActionDef[] = [
  {
    id: 'movel.inserir',
    group: 'content',
    title: { pt: 'Inserir móvel', en: 'Place furniture' },
    description: {
      pt: 'Insere uma instância de um móvel importado já carregado no projeto.',
      en: 'Places an instance of a furniture asset already loaded in the project.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        assetId: {
          type: 'string',
          minLength: 1,
          description: {
            pt: 'Móvel importado; ausente = o único asset do projeto.',
            en: 'Imported furniture; absent = the project single asset.',
          },
        },
        x: { type: 'number', minimum: -100000, maximum: 100000 },
        y: { type: 'number', minimum: -100000, maximum: 100000 },
        z: { type: 'number', minimum: -1000, maximum: 1000 },
        rotation: { type: 'number', minimum: -Math.PI * 2, maximum: Math.PI * 2 },
        scale: { type: 'number', minimum: 0.0001, maximum: 1000 },
        mirrored: { type: 'boolean' },
        name: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['levelId', 'x', 'y'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      const assets = p.furniture?.assets ?? {};
      const ids = Object.keys(assets);
      if (ids.length === 0) {
        throw new ActionError(
          'invalid_params',
          'o projeto não tem móveis importados; carregue um asset antes de inserir',
        );
      }
      const assetId = textoOpcional(params.assetId, 'assetId') ?? (ids.length === 1 ? ids[0]! : undefined);
      if (assetId === undefined) {
        throw new ActionError('invalid_params', 'informe "assetId": o projeto tem mais de um móvel importado', {
          assets: ids,
        });
      }
      const asset = assets[assetId];
      if (!asset) {
        throw new ActionError('not_found', `móvel importado inexistente: "${assetId}"`, { assetId });
      }

      const x = numero(params.x, 'x');
      const y = numero(params.y, 'y');
      const z = numeroOpcional(params.z, 'z') ?? 0;
      const rotation = numeroOpcional(params.rotation, 'rotation') ?? 0;
      const scale = numeroOpcional(params.scale, 'scale') ?? 1;
      if (!(scale > 0)) throw new ActionError('invalid_params', '"scale" deve ser maior que zero');
      const mirrored = booleano(params.mirrored, 'mirrored', false);
      const name = (textoOpcional(params.name, 'name') ?? asset.name).trim();
      if (!name) throw new ActionError('invalid_params', '"name" não pode ser vazio');

      const id = ctx.newId('fu');
      return {
        commands: [
          {
            type: 'addFurniture',
            furniture: {
              id,
              kind: 'furniture',
              assetId,
              levelId: nivel.id,
              x,
              y,
              z,
              rotation,
              scale,
              mirrored,
              name,
            },
          },
        ],
        result: { id, assetId, levelId: nivel.id },
      };
    },
  },
  {
    id: 'movel.listar',
    group: 'query',
    title: { pt: 'Listar móveis', en: 'List furniture' },
    description: {
      pt: 'Assets importados e instâncias do projeto, com nível e posição.',
      en: 'Imported assets and project instances, with level and position.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
      },
      additionalProperties: false,
    },
    headless: true,
    mutates: false,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const levelId = textoOpcional(params.levelId, 'levelId');
      if (levelId !== undefined && !p.levels.some((l) => l.id === levelId)) {
        throw new ActionError('not_found', `nível inexistente: "${levelId}"`, { levelId });
      }
      const assets = Object.entries(p.furniture?.assets ?? {}).map(([id, asset]) => ({
        id,
        name: asset.name,
        sourceFileName: asset.sourceFileName,
        bbox: { min: [...asset.bbox.min], max: [...asset.bbox.max] },
      }));
      const instances = Object.values(p.elements)
        .filter(isFurniture)
        .filter((f) => levelId === undefined || f.levelId === levelId)
        .map((f) => ({
          id: f.id,
          assetId: f.assetId,
          levelId: f.levelId,
          x: f.x,
          y: f.y,
          z: f.z,
          rotation: f.rotation,
          scale: f.scale,
          mirrored: f.mirrored,
          name: f.name,
        }));
      return { result: { assets, instances } };
    },
  },
];
