/**
 * Ação `superficies.ambiente`: aplica piso (respeitando `sobreLaje` quando há laje no nível) e/ou forro vinculado na
 * face interna de um ambiente específico ou de todos os ambientes fechados do nível.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import { resolveRooms, type ResolvedRoom } from '@hestia/engine';
import { pointInPolygon } from '@hestia/geom';
import {
  ceilingsOnLevel,
  floorPolygon,
  floorsOnLevel,
  floorTypeThickness,
  isSlab,
  makeCeiling,
  makeFloor,
  type Command,
  type Project,
} from '@hestia/model';
import { interiorPoint } from '@hestia/tools';
import {
  afirmarSemErrosNovos,
  applyCommand,
  booleano,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  semFechamento,
  textoOpcional,
  tipoDe,
} from './common.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    ambienteId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Id do ambiente alvo; omita se usar todos=true.', en: 'Target room id; omit when todos=true.' },
    },
    todos: {
      type: 'boolean',
      description: { pt: 'Aplica em todos os ambientes fechados do nível.', en: 'Applies to all closed rooms on the level.' },
    },
    piso: { type: 'boolean', description: { pt: 'Aplicar piso (padrão true).', en: 'Apply floor (default true).' } },
    forro: { type: 'boolean', description: { pt: 'Aplicar forro vinculado (padrão true).', en: 'Apply linked ceiling (default true).' } },
    pisoTipoId: { type: 'string', minLength: 1 },
    forroTipoId: { type: 'string', minLength: 1 },
    sobreLaje: {
      type: 'boolean',
      description: { pt: 'Apoiar piso sobre a laje do nível; ausente = detecta laje no nível.', en: 'Rest floor on level slab; absent = auto-detect.' },
    },
    alturaForro: { type: 'number', minimum: 0.5, maximum: 20 },
    ignorarExistentes: {
      type: 'boolean',
      description: { pt: 'Pular ambientes que já têm piso/forro (padrão true).', en: 'Skip rooms that already have a floor/ceiling (default true).' },
    },
  },
  required: ['levelId'],
  additionalProperties: false,
};

function alvosDoNivel(p: Project, levelId: string, ambienteId: string | undefined, todos: boolean): ResolvedRoom[] {
  if (ambienteId && todos) {
    throw new ActionError('invalid_params', 'informe "ambienteId" OU "todos": true, não ambos');
  }
  if (!ambienteId && !todos) {
    throw new ActionError('invalid_params', 'informe "ambienteId" ou "todos": true');
  }
  const resolvidos = resolveRooms(p, levelId);
  if (ambienteId) {
    const sala = resolvidos.find((r) => r.roomId === ambienteId);
    if (!sala) throw new ActionError('not_found', `ambiente inexistente neste nível: "${ambienteId}"`, { ambienteId });
    if (!sala.polygon || sala.problem !== null) {
      throw new ActionError('invalid_params', `o ambiente "${sala.name}" não está fechado (${sala.problem ?? 'sem contorno'})`, { ambienteId });
    }
    return [sala];
  }
  const fechados = resolvidos.filter((r) => r.polygon && r.problem === null);
  if (fechados.length === 0) {
    throw new ActionError('invalid_params', `não há ambientes fechados no nível "${levelId}"`, { levelId });
  }
  return fechados;
}

function aplicarSuperficies(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const ambienteId = textoOpcional(params.ambienteId, 'ambienteId');
  const todos = booleano(params.todos, 'todos', false);
  const criarPiso = booleano(params.piso, 'piso', true);
  const criarForro = booleano(params.forro, 'forro', true);
  if (!criarPiso && !criarForro) {
    throw new ActionError('invalid_params', 'ao menos um entre "piso" e "forro" precisa ser true');
  }

  const salas = alvosDoNivel(p, nivel.id, ambienteId, todos);
  const ignorarExistentes = booleano(params.ignorarExistentes, 'ignorarExistentes', true);
  const alturaForro = numeroOpcional(params.alturaForro, 'alturaForro');

  const temLaje = Object.values(p.elements).some((e) => isSlab(e) && e.levelId === nivel.id);
  const sobreLaje = params.sobreLaje === undefined ? temLaje : booleano(params.sobreLaje, 'sobreLaje', temLaje);
  const pisoPadrao = sobreLaje && p.floorTypes.ft_acab ? 'ft_acab' : undefined;
  const pisoTipoId = criarPiso
    ? tipoDe(p.floorTypes, params.pisoTipoId ?? pisoPadrao, 'pisoTipoId', 'tipo de piso')
    : null;
  const forroTipoId = criarForro
    ? tipoDe(p.ceilingTypes, params.forroTipoId, 'forroTipoId', 'tipo de forro')
    : null;

  const pisosAtuais = floorsOnLevel(p, nivel.id);
  const forrosAtuais = ceilingsOnLevel(p, nivel.id);
  const sim = structuredClone(p);
  const commands: Command[] = [];
  const pisosCriados: Array<{ id: string; ambienteId: string; area: number }> = [];
  const forrosCriados: Array<{ id: string; ambienteId: string; area: number }> = [];
  let ignorados = 0;

  for (const sala of salas) {
    const poly = sala.polygon!;
    const boundary = semFechamento(poly[0]!);
    const holes = poly.slice(1).map(semFechamento);
    const pt = interiorPoint(poly);

    if (criarPiso && pisoTipoId) {
      const jaTemPiso = ignorarExistentes && pt !== null && pisosAtuais.some((fl) => pointInPolygon(pt, floorPolygon(fl)));
      if (jaTemPiso) {
        ignorados++;
      } else {
        const floor = makeFloor({
          id: ctx.newId('fl'),
          typeId: pisoTipoId,
          levelId: nivel.id,
          boundary,
          ...(holes.length ? { holes } : {}),
          ...(sobreLaje ? { heightOffset: floorTypeThickness(p.floorTypes[pisoTipoId]!) } : {}),
        });
        const cmd: Command = { type: 'addFloor', floor };
        applyCommand(sim, cmd);
        commands.push(cmd);
        pisosCriados.push({ id: floor.id, ambienteId: sala.roomId, area: sala.area });
      }
    }

    if (criarForro && forroTipoId) {
      const jaTemForro =
        ignorarExistentes &&
        forrosAtuais.some((cl) => cl.roomId === sala.roomId || (pt !== null && pointInPolygon(pt, [cl.boundary, ...cl.holes])));
      if (jaTemForro) {
        ignorados++;
      } else {
        const ceiling = makeCeiling({
          id: ctx.newId('cl'),
          typeId: forroTipoId,
          levelId: nivel.id,
          boundary,
          roomId: sala.roomId,
          ...(holes.length ? { holes } : {}),
          ...(alturaForro !== undefined ? { heightOffset: alturaForro } : {}),
        });
        const cmd: Command = { type: 'addCeiling', ceiling };
        applyCommand(sim, cmd);
        commands.push(cmd);
        forrosCriados.push({ id: ceiling.id, ambienteId: sala.roomId, area: sala.area });
      }
    }
  }

  afirmarSemErrosNovos(p, sim, 'aplicar superfícies nos ambientes');

  return {
    commands,
    result: {
      pisos: pisosCriados,
      forros: forrosCriados,
      ignorados,
      sobreLaje,
    },
  };
}

/** Ação composta para revestir ambientes com piso e forro na face interna. */
export const roomSurfaceActions: readonly ActionDef[] = [
  {
    id: 'superficies.ambiente',
    group: 'model',
    title: { pt: 'Aplicar piso e forro em ambientes', en: 'Apply floor and ceiling to rooms' },
    description: {
      pt: 'Aplica piso (sobre laje automaticamente se houver laje no nível) e/ou forro vinculado na face interna de um ambiente ou de todos os ambientes fechados do nível.',
      en: 'Applies inner-face floor (resting on slab when present) and/or linked ceiling to one room or all closed rooms on the level.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: aplicarSuperficies,
  },
];
