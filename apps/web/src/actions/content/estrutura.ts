/**
 * Ações da tríade estrutural (docs/ia/PLANO.md §5, frente a3): pilar, viga e sapata.
 *
 * Reusam `makeColumn`/`makeBeam`/`makeFooting` e os catálogos de tipo do projeto. A ação valida nível, tipo e geometria
 * e devolve `addColumn`/`addBeam`/`addFooting`; quem aplica é o host, num lote atômico.
 */

import { ActionError, type ActionDef, type ActionResult } from '@hestia/action-api';
import {
  beamTypeMap,
  columnTypeMap,
  footingTypeMap,
  isColumn,
  makeBeam,
  makeColumn,
  makeFooting,
  type BeamJustify,
  type Id,
  type Project,
} from '@hestia/model';
import {
  PONTO_SCHEMA,
  distancia,
  escolha,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  texto,
  textoOpcional,
  tipoDe,
} from './common.ts';

const JUSTIFICATIVAS = ['center', 'left', 'right'] as const;

/** Nível de topo opcional, conferido no projeto. */
function topoDe(p: Project, valor: string | undefined, campo: string): string | undefined {
  if (valor === undefined) return undefined;
  const id = texto(valor, campo);
  if (!p.levels.some((l) => l.id === id)) {
    throw new ActionError('not_found', `nível de topo inexistente: "${id}"`, { [campo]: id });
  }
  return id;
}

export const estruturaActions: readonly ActionDef[] = [
  {
    id: 'pilar.criar',
    group: 'content',
    title: { pt: 'Criar pilar', en: 'Create column' },
    description: {
      pt: 'Cria um pilar com um tipo existente do projeto.',
      en: 'Creates a column with an existing project type.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        typeId: { type: 'string', minLength: 1 },
        at: PONTO_SCHEMA,
        rotation: { type: 'number', minimum: -Math.PI * 2, maximum: Math.PI * 2 },
        height: { type: 'number', minimum: 0.1, maximum: 50 },
        baseOffset: { type: 'number', minimum: -100, maximum: 100 },
        topLevelId: { type: 'string', minLength: 1 },
        topOffset: { type: 'number', minimum: -100, maximum: 100 },
        mark: { type: 'string', maxLength: 40 },
        comments: { type: 'string', maxLength: 2000 },
      },
      required: ['levelId', 'at'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      const typeId = tipoDe(columnTypeMap(p), params.typeId, 'typeId', 'tipo de pilar');
      const at = ponto(params.at, 'at');
      const rotation = numeroOpcional(params.rotation, 'rotation') ?? 0;
      const baseOffset = numeroOpcional(params.baseOffset, 'baseOffset') ?? 0;
      const topOffset = numeroOpcional(params.topOffset, 'topOffset') ?? 0;
      const topLevelId = topoDe(p, textoOpcional(params.topLevelId, 'topLevelId'), 'topLevelId') ?? null;
      const height = numeroOpcional(params.height, 'height') ?? 2.8;
      if (!(height > 0.05)) throw new ActionError('invalid_params', '"height" deve ser maior que 0,05 m');
      if (topLevelId !== null) {
        const topo = p.levels.find((l) => l.id === topLevelId);
        const z0 = nivel.elevation + baseOffset;
        const z1 = (topo?.elevation ?? 0) + topOffset;
        if (z1 - z0 <= 0.05) {
          throw new ActionError('invalid_params', 'o topo do pilar precisa ficar acima da base em mais de 0,05 m', {
            levelId: nivel.id,
            topLevelId,
          });
        }
      }
      const id = ctx.newId('c');
      return {
        commands: [
          {
            type: 'addColumn',
            column: makeColumn({
              id,
              typeId,
              levelId: nivel.id,
              at,
              rotation,
              baseOffset,
              topLevelId,
              topOffset,
              height,
              mark: textoOpcional(params.mark, 'mark') ?? '',
              comments: textoOpcional(params.comments, 'comments') ?? '',
            }),
          },
        ],
        result: { id, typeId, levelId: nivel.id },
      };
    },
  },
  {
    id: 'viga.criar',
    group: 'content',
    title: { pt: 'Criar viga', en: 'Create beam' },
    description: {
      pt: 'Cria uma viga reta ou em arco entre dois pontos, com um tipo existente do projeto.',
      en: 'Creates a straight or arched beam between two points, with an existing project type.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        typeId: { type: 'string', minLength: 1 },
        a: PONTO_SCHEMA,
        b: PONTO_SCHEMA,
        sag: { type: 'number', minimum: -1000, maximum: 1000 },
        zOffset: { type: 'number', minimum: -100, maximum: 100 },
        justify: { type: 'string', enum: [...JUSTIFICATIVAS] },
        mark: { type: 'string', maxLength: 40 },
        comments: { type: 'string', maxLength: 2000 },
      },
      required: ['levelId', 'a', 'b'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      const typeId = tipoDe(beamTypeMap(p), params.typeId, 'typeId', 'tipo de viga');
      const a = ponto(params.a, 'a');
      const b = ponto(params.b, 'b');
      const vao = distancia(a, b);
      if (vao <= 0.05) {
        throw new ActionError('invalid_params', 'a viga precisa de mais de 0,05 m entre "a" e "b"', { vao });
      }
      const sag = numeroOpcional(params.sag, 'sag') ?? 0;
      if (Math.abs(sag) > vao / 2 + 1e-9) {
        throw new ActionError('invalid_params', 'a flecha da viga não pode passar de metade do vão', { sag, vao });
      }
      const justify: BeamJustify =
        params.justify === undefined ? 'center' : escolha(params.justify, 'justify', JUSTIFICATIVAS);
      const id = ctx.newId('b');
      return {
        commands: [
          {
            type: 'addBeam',
            beam: makeBeam({
              id,
              typeId,
              levelId: nivel.id,
              a,
              b,
              sag,
              zOffset: numeroOpcional(params.zOffset, 'zOffset') ?? 0,
              justify,
              mark: textoOpcional(params.mark, 'mark') ?? '',
              comments: textoOpcional(params.comments, 'comments') ?? '',
            }),
          },
        ],
        result: { id, typeId, levelId: nivel.id },
      };
    },
  },
  {
    id: 'sapata.criar',
    group: 'content',
    title: { pt: 'Criar sapata', en: 'Create footing' },
    description: {
      pt: 'Cria uma sapata isolada ou bloco de coroamento, opcionalmente vinculada a um pilar.',
      en: 'Creates an isolated footing or pile cap, optionally linked to a column.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        typeId: { type: 'string', minLength: 1 },
        at: PONTO_SCHEMA,
        rotation: { type: 'number', minimum: -Math.PI * 2, maximum: Math.PI * 2 },
        heightOffset: { type: 'number', minimum: -100, maximum: 100 },
        eccentricityX: { type: 'number', minimum: -100, maximum: 100 },
        eccentricityY: { type: 'number', minimum: -100, maximum: 100 },
        columnId: { type: 'string', minLength: 1 },
        mark: { type: 'string', maxLength: 40 },
        comments: { type: 'string', maxLength: 2000 },
      },
      required: ['levelId', 'at'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      const typeId = tipoDe(footingTypeMap(p), params.typeId, 'typeId', 'tipo de sapata');
      const at = ponto(params.at, 'at');
      const columnId = textoOpcional(params.columnId, 'columnId');
      if (columnId !== undefined && !isColumn(p.elements[columnId])) {
        throw new ActionError('not_found', `pilar inexistente: "${columnId}"`, { columnId });
      }
      const id: Id = ctx.newId('f');
      return {
        commands: [
          {
            type: 'addFooting',
            footing: makeFooting({
              id,
              typeId,
              levelId: nivel.id,
              at,
              rotation: numeroOpcional(params.rotation, 'rotation') ?? 0,
              heightOffset: numeroOpcional(params.heightOffset, 'heightOffset') ?? 0,
              eccentricityX: numeroOpcional(params.eccentricityX, 'eccentricityX') ?? 0,
              eccentricityY: numeroOpcional(params.eccentricityY, 'eccentricityY') ?? 0,
              columnId: columnId ?? null,
              mark: textoOpcional(params.mark, 'mark') ?? '',
              comments: textoOpcional(params.comments, 'comments') ?? '',
            }),
          },
        ],
        result: { id, typeId, levelId: nivel.id },
      };
    },
  },
];

