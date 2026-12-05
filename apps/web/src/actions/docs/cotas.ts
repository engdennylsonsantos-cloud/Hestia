/**
 * Cotas automáticas da planta (docs/ia/PLANO.md §5, frente a2).
 *
 * Reusa o mesmo serviço do diálogo de cotas automáticas: `cotasAutomaticas` de `@hestia/engine`, chamado por
 * `editor.cotasAutomaticasDaPlanta`. A ação só devolve os `addDimension`; quem aplica é o host, num lote atômico.
 */

import { ActionError, type ActionDef, type ActionResult } from '@hestia/action-api';
import {
  OPENING_DIM_REFS,
  WALL_DIM_REFS,
  isOpeningDimRef,
  isWallDimRef,
  type OpeningDimRef,
  type WallDimRef,
} from '@hestia/model';
import { cotasAutomaticas, type AutoCotaOptions } from '@hestia/engine';
import {
  booleano,
  escolha,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  planoDe,
  ponto,
  texto,
} from './common.ts';

const LADOS = ['todos', 'sul', 'norte', 'oeste', 'leste', 'maisProximo'] as const;

export const cotasActions: readonly ActionDef[] = [
  {
    id: 'cotas.automaticas',
    group: 'docs',
    title: { pt: 'Gerar cotas automáticas', en: 'Generate automatic dimensions' },
    description: {
      pt: 'Cota o nível (ou a planta de área) por camadas: aberturas, paredes, contorno e total, nos lados escolhidos.',
      en: 'Dimensions the level (or area plan) in layers: openings, walls, outline and overall, on the chosen sides.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        planId: {
          type: 'string',
          minLength: 1,
          description: {
            pt: 'Planta de área que recebe as cotas; ausente = planta de piso do nível.',
            en: 'Area plan that receives the dimensions; absent = the level floor plan.',
          },
        },
        lados: { type: 'string', enum: [...LADOS] },
        clique: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          required: ['x', 'y'],
          additionalProperties: false,
        },
        offset: { type: 'number', minimum: 0.1, maximum: 100 },
        espacamento: { type: 'number', minimum: 0.1, maximum: 100 },
        geral: { type: 'boolean' },
        geometria: { type: 'boolean' },
        paredes: { type: 'boolean' },
        aberturas: { type: 'boolean' },
        openingRef: { type: 'string', enum: [...OPENING_DIM_REFS] },
        wallRef: { type: 'string', enum: [...WALL_DIM_REFS] },
        somenteExternas: { type: 'boolean' },
      },
      required: ['levelId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      const planId = params.planId === undefined ? undefined : texto(params.planId, 'planId').trim();
      if (planId !== undefined) {
        const plano = planoDe(p, planId);
        if (plano.levelId !== nivel.id) {
          throw new ActionError(
            'invalid_params',
            `a planta "${planId}" é do nível "${plano.levelId}", não de "${nivel.id}"`,
            { planId, levelId: nivel.id },
          );
        }
      }

      const lados = params.lados === undefined ? undefined : escolha(params.lados, 'lados', LADOS);
      if (lados === 'maisProximo' && params.clique === undefined) {
        throw new ActionError('invalid_params', '"clique" é obrigatório com lados = "maisProximo"');
      }

      const opts: AutoCotaOptions = {};
      if (lados !== undefined) opts.lados = lados;
      if (params.clique !== undefined) opts.clique = ponto(params.clique, 'clique');
      const offset = numeroOpcional(params.offset, 'offset');
      if (offset !== undefined) opts.offset = offset;
      const espacamento = numeroOpcional(params.espacamento, 'espacamento');
      if (espacamento !== undefined) opts.espacamento = espacamento;
      if (params.geral !== undefined) opts.geral = booleano(params.geral, 'geral', true);
      if (params.geometria !== undefined) opts.geometria = booleano(params.geometria, 'geometria', true);
      if (params.paredes !== undefined) opts.paredes = booleano(params.paredes, 'paredes', true);
      if (params.aberturas !== undefined) opts.aberturas = booleano(params.aberturas, 'aberturas', true);
      if (params.openingRef !== undefined) {
        const ref = texto(params.openingRef, 'openingRef');
        if (!isOpeningDimRef(ref)) throw new ActionError('invalid_params', `"openingRef" inválido: "${ref}"`);
        opts.openingRef = ref as OpeningDimRef;
      }
      if (params.wallRef !== undefined) {
        const ref = texto(params.wallRef, 'wallRef');
        if (!isWallDimRef(ref)) throw new ActionError('invalid_params', `"wallRef" inválido: "${ref}"`);
        opts.wallRef = ref as WallDimRef;
      }
      if (params.somenteExternas !== undefined) {
        opts.somenteExternas = booleano(params.somenteExternas, 'somenteExternas', true);
      }

      const cotas = cotasAutomaticas(p, nivel.id, opts);
      const commands = cotas.map((dimension) => ({
        type: 'addDimension',
        levelId: nivel.id,
        ...(planId === undefined ? {} : { planId }),
        dimension: { ...dimension, id: ctx.newId('dim') },
      }));
      return {
        commands,
        result: {
          count: commands.length,
          levelId: nivel.id,
          ...(planId === undefined ? {} : { planId }),
        },
      };
    },
  },
];
