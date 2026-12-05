/**
 * Anotações e plantas de área (docs/ia/PLANO.md §5, frente a2).
 *
 * Textos, etiquetas de ambiente e plantas de área: as ações montam o objeto e devolvem o comando (`addText`,
 * `addRoomTag`, `addAreaPlan`). A validação reusa `textIssue`, `roomTagIssue` e `areaPlanIssue` do modelo.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue } from '@hestia/action-api';
import {
  DEFAULT_AREA_GRAPHICS,
  DEFAULT_TAG_FIELDS,
  areaPlanIssue,
  isRoom,
  roomTagIssue,
  textIssue,
  type AreaPlan,
  type AreaPlanAnnotations,
  type Project,
  type RoomTag,
  type TagField,
  type TagLeader,
  type TextNote,
} from '@hestia/model';
import { resolveRooms, roomReferencePoint } from '@hestia/engine';
import {
  PONTO_SCHEMA,
  booleano,
  escolha,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  planoDe,
  ponto,
  pontos,
  secaoDe,
  texto,
  textoOpcional,
  textos,
} from './common.ts';

const CAMPOS = ['name', 'number', 'area', 'category', 'level', 'perimeter', 'volume', 'custom'] as const;
const CHAMADAS = ['none', 'straight', 'kinked', 'crossed'] as const;
const ORIENTACOES = ['horizontal', 'vertical'] as const;
const ALINHAMENTOS = ['left', 'center', 'right'] as const;
/** Altura padrão do texto de anotação (mm de papel), a mesma da ferramenta de texto. */
const ALTURA_TEXTO_PADRAO = 2.5;
/** Escala padrão da planta de área, a mesma do diálogo existente. */
const ESCALA_PLANTA_PADRAO = 50;

function anotacoesDoNivel(p: Project, levelId: string, novo: (prefix: string) => string): AreaPlanAnnotations {
  const nivel = p.levels.find((l) => l.id === levelId);
  return {
    dimensions: (nivel?.dimensions ?? []).map((d) => ({
      ...d,
      id: novo('dim'),
      a: { ...d.a },
      b: { ...d.b },
      ...(d.textAt ? { textAt: { ...d.textAt } } : {}),
      ...(d.refs ? { refs: { ...(d.refs.a ? { a: { ...d.refs.a } } : {}), ...(d.refs.b ? { b: { ...d.refs.b } } : {}) } } : {}),
    })),
    texts: (nivel?.texts ?? []).map((t) => ({
      ...t,
      id: novo('txt'),
      at: { ...t.at },
      ...(t.leader ? { leader: t.leader.map((q) => ({ ...q })) } : {}),
    })),
    detailLines: (nivel?.detailLines ?? []).map((x) => ({ ...x, id: novo('dl'), a: { ...x.a }, b: { ...x.b } })),
    detailRegions: (nivel?.detailRegions ?? []).map((x) => ({
      ...x,
      id: novo('dr'),
      boundary: x.boundary.map((q) => ({ ...q })),
    })),
    tags: (nivel?.tags ?? []).map((x) => ({ ...x, id: novo('tag'), at: { ...x.at } })),
  };
}

function textoNote(id: string, params: Readonly<Record<string, JsonValue>>): TextNote {
  return {
    id,
    at: ponto(params.at, 'at'),
    text: texto(params.text, 'text'),
    height: numeroOpcional(params.height, 'height') ?? ALTURA_TEXTO_PADRAO,
    rotation: numeroOpcional(params.rotation, 'rotation') ?? 0,
  };
}

export const anotacaoActions: readonly ActionDef[] = [
  {
    id: 'texto.criar',
    group: 'docs',
    title: { pt: 'Criar texto', en: 'Create text' },
    description: {
      pt: 'Cria uma nota de texto na planta de piso, na planta de área ou no corte/elevação.',
      en: 'Creates a text note on the floor plan, area plan or section/elevation.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        planId: { type: 'string', minLength: 1 },
        sectionId: { type: 'string', minLength: 1 },
        at: PONTO_SCHEMA,
        text: { type: 'string', minLength: 1, maxLength: 2000 },
        height: { type: 'number', minimum: 0.1, maximum: 100 },
        rotation: { type: 'number', minimum: -360, maximum: 360 },
        width: { type: 'number', minimum: 0.1 },
        frame: { type: 'boolean' },
        familyId: { type: 'string', minLength: 1 },
        leader: {
          type: 'array',
          items: PONTO_SCHEMA,
          minItems: 2,
          maxItems: 20,
        },
        bold: { type: 'boolean' },
        italic: { type: 'boolean' },
        underline: { type: 'boolean' },
        align: { type: 'string', enum: [...ALINHAMENTOS] },
      },
      required: ['levelId', 'at', 'text'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      if (params.planId !== undefined && params.sectionId !== undefined) {
        throw new ActionError('invalid_params', 'informe "planId" ou "sectionId", não os dois');
      }
      if (params.planId !== undefined && planoDe(p, params.planId).levelId !== nivel.id) {
        throw new ActionError('invalid_params', `a planta "${texto(params.planId, 'planId')}" não é do nível "${nivel.id}"`);
      }
      if (params.sectionId !== undefined) secaoDe(p, params.sectionId);
      const note: TextNote = {
        ...textoNote(ctx.newId('txt'), params),
        ...(params.width === undefined ? {} : { width: numeroOpcional(params.width, 'width') }),
        ...(params.frame === undefined ? {} : { frame: booleano(params.frame, 'frame', false) }),
        ...(params.familyId === undefined ? {} : { familyId: texto(params.familyId, 'familyId') }),
        ...(params.leader === undefined ? {} : { leader: pontos(params.leader, 'leader') }),
        ...(params.bold === undefined ? {} : { bold: booleano(params.bold, 'bold', false) }),
        ...(params.italic === undefined ? {} : { italic: booleano(params.italic, 'italic', false) }),
        ...(params.underline === undefined ? {} : { underline: booleano(params.underline, 'underline', false) }),
        ...(params.align === undefined ? {} : { align: escolha(params.align, 'align', ALINHAMENTOS) }),
      };
      const issue = textIssue(note);
      if (issue) throw new ActionError('invalid_params', issue, { levelId: nivel.id });
      const planId = params.planId === undefined ? undefined : texto(params.planId, 'planId');
      const sectionId = params.sectionId === undefined ? undefined : texto(params.sectionId, 'sectionId');
      return {
        commands: [
          {
            type: 'addText',
            levelId: nivel.id,
            ...(planId === undefined ? {} : { planId }),
            ...(sectionId === undefined ? {} : { sectionId }),
            text: note,
          },
        ],
        result: { id: note.id, levelId: nivel.id },
      };
    },
  },
  {
    id: 'etiqueta.ambiente',
    group: 'docs',
    title: { pt: 'Criar etiqueta de ambiente', en: 'Create room tag' },
    description: {
      pt: 'Cria a etiqueta de um ambiente na planta de área, com campos, orientação e chamada.',
      en: 'Creates a room tag in the area plan, with fields, orientation and leader.',
    },
    params: {
      type: 'object',
      properties: {
        planId: { type: 'string', minLength: 1 },
        roomId: { type: 'string', minLength: 1 },
        at: PONTO_SCHEMA,
        orientation: { type: 'string', enum: [...ORIENTACOES] },
        leader: { type: 'string', enum: [...CHAMADAS] },
        fields: { type: 'array', items: { type: 'string', enum: [...CAMPOS] }, minItems: 1 },
        custom: { type: 'string', maxLength: 500 },
        visible: { type: 'boolean' },
      },
      required: ['planId', 'roomId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const plano = planoDe(p, params.planId);
      const roomId = texto(params.roomId, 'roomId');
      const room = p.elements[roomId];
      if (!isRoom(room)) {
        throw new ActionError('not_found', `ambiente inexistente: "${roomId}"`, { roomId });
      }
      if (room.levelId !== plano.levelId) {
        throw new ActionError('invalid_params', `o ambiente "${roomId}" não é do nível da planta`, { roomId });
      }
      if (plano.tags.some((t) => t.roomId === roomId)) {
        throw new ActionError('invalid_params', `o ambiente "${roomId}" já tem etiqueta nesta planta`, { roomId });
      }
      const campos: TagField[] = params.fields === undefined
        ? [...(plano.graphics.tagDefault.fields.length ? plano.graphics.tagDefault.fields : DEFAULT_TAG_FIELDS)]
        : (textos(params.fields, 'fields', CAMPOS) as TagField[]);
      const leader: TagLeader = params.leader === undefined
        ? (room.labelLeader && room.labelLeader !== 'auto' ? room.labelLeader : 'none')
        : escolha(params.leader, 'leader', CHAMADAS);
      const at = params.at === undefined ? posicaoDaEtiqueta(p, plano.levelId, roomId) : ponto(params.at, 'at');
      const tag: RoomTag = {
        id: ctx.newId('tag'),
        planId: plano.id,
        roomId,
        at,
        orientation: params.orientation === undefined
          ? plano.graphics.tagDefault.orientation
          : escolha(params.orientation, 'orientation', ORIENTACOES),
        leader,
        fields: campos,
        ...(params.custom === undefined ? {} : { custom: texto(params.custom, 'custom') }),
        visible: booleano(params.visible, 'visible', true),
      };
      const issue = roomTagIssue(tag);
      if (issue) throw new ActionError('invalid_params', issue, { planId: plano.id, roomId });
      return {
        commands: [{ type: 'addRoomTag', planId: plano.id, tag }],
        result: { id: tag.id, planId: plano.id, roomId },
      };
    },
  },
  {
    id: 'plantaarea.criar',
    group: 'docs',
    title: { pt: 'Criar planta de área', en: 'Create area plan' },
    description: {
      pt: 'Cria a planta de área de um nível, copiando as anotações do nível com ids novos.',
      en: 'Creates the area plan of a level, copying the level annotations with fresh ids.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        name: { type: 'string', minLength: 1, maxLength: 80 },
        scale: { type: 'number', minimum: 1, maximum: 5000 },
        schemeId: { type: 'string', minLength: 1 },
      },
      required: ['levelId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      const schemeId = textoOpcional(params.schemeId, 'schemeId');
      if (schemeId !== undefined && !(p.colorSchemes ?? []).some((s) => s.id === schemeId)) {
        throw new ActionError('not_found', `esquema de cores inexistente: "${schemeId}"`, { schemeId });
      }
      const plan: AreaPlan = {
        id: ctx.newId('ap'),
        name: (textoOpcional(params.name, 'name') ?? `Planta de área ${nivel.name}`).trim(),
        levelId: nivel.id,
        scale: numeroOpcional(params.scale, 'scale') ?? ESCALA_PLANTA_PADRAO,
        annotations: anotacoesDoNivel(p, nivel.id, (prefix) => ctx.newId(prefix)),
        graphics: {
          ...DEFAULT_AREA_GRAPHICS,
          showDimensions: true,
          showAnnotations: true,
          tagDefault: { ...DEFAULT_AREA_GRAPHICS.tagDefault, fields: [...DEFAULT_TAG_FIELDS] },
        },
        tags: [],
        ...(schemeId === undefined ? {} : { schemeId }),
      };
      const issue = areaPlanIssue(p, plan);
      if (issue) throw new ActionError('invalid_params', issue, { levelId: nivel.id });
      return {
        commands: [{ type: 'addAreaPlan', plan }],
        result: { id: plan.id, name: plan.name, levelId: nivel.id, scale: plan.scale },
      };
    },
  },
];

/** Posição padrão da etiqueta: a do rótulo do ambiente, a referência dele ou o centro do circuito fechado. */
function posicaoDaEtiqueta(p: Project, levelId: string, roomId: string): { x: number; y: number } {
  const room = p.elements[roomId];
  if (!isRoom(room)) throw new ActionError('not_found', `ambiente inexistente: "${roomId}"`, { roomId });
  if (room.labelPosition) return { ...room.labelPosition };
  if (room.referencePoint) return { ...room.referencePoint };
  const resolvido = resolveRooms(p, levelId).find((r) => r.roomId === roomId);
  const centro = resolvido?.polygon ? roomReferencePoint(resolvido.polygon) : null;
  return { ...(centro ?? resolvido?.point ?? room.point) };
}

/** Exportado para o teste conferir o recorte de anotações sem instanciar a ação. */
export const anotacoesDaPlanta = anotacoesDoNivel;
