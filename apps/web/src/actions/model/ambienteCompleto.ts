/**
 * Ação `ambiente.completo`: cria um ambiente fechado (retângulo ou polígono) com paredes (reaproveitando segmentos
 * existentes quando coincidem), Room resolvido pela face interna, piso (respeitando `sobreLaje` se houver laje no
 * nível) e forro vinculado ao ambiente.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import { resolveRooms } from '@hestia/engine';
import { type Vec2 } from '@hestia/geom';
import {
  floorTypeThickness,
  formatQuantity,
  isSlab,
  makeCeiling,
  makeFloor,
  makeRoom,
  makeWall,
  unitsOf,
  wallConflict,
  wallsOnLevel,
  type Command,
  type Project,
  type Wall,
} from '@hestia/model';
import { interiorPoint, nextRoomNumber } from '@hestia/tools';
import {
  CONTORNO_SCHEMA,
  PONTO_SCHEMA,
  afirmarSemErrosNovos,
  applyCommand,
  booleano,
  contorno,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  semFechamento,
  texto,
  tipoDe,
} from './common.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    nome: { type: 'string', minLength: 1, maxLength: 200 },
    origem: {
      ...PONTO_SCHEMA,
      description: { pt: 'Canto inferior esquerdo (m) no modo retangular; padrão {x:0, y:0}.', en: 'Bottom-left corner (m) in rectangle mode; default {x:0, y:0}.' },
    },
    largura: { type: 'number', minimum: 0.4, maximum: 500, description: { pt: 'Largura entre eixos das paredes (m).', en: 'Width between wall axes (m).' } },
    profundidade: { type: 'number', minimum: 0.4, maximum: 500, description: { pt: 'Profundidade entre eixos das paredes (m).', en: 'Depth between wall axes (m).' } },
    contorno: {
      ...CONTORNO_SCHEMA,
      description: { pt: 'Vértices alternativos (eixo das paredes) para ambientes não retangulares.', en: 'Alternative wall-axis vertices for polygonal rooms.' },
    },
    paredeTipoId: { type: 'string', minLength: 1 },
    altura: { type: 'number', minimum: 0.5, maximum: 20 },
    comPiso: { type: 'boolean', description: { pt: 'Criar piso na face interna (padrão true).', en: 'Create inner-face floor (default true).' } },
    pisoTipoId: { type: 'string', minLength: 1 },
    sobreLaje: {
      type: 'boolean',
      description: { pt: 'Apoiar piso sobre a laje do nível; ausente = detecta se já existe laje no nível.', en: 'Rest floor on level slab; absent = auto-detect.' },
    },
    comForro: { type: 'boolean', description: { pt: 'Criar forro vinculado na face interna (padrão true).', en: 'Create linked inner-face ceiling (default true).' } },
    forroTipoId: { type: 'string', minLength: 1 },
    alturaForro: { type: 'number', minimum: 0.5, maximum: 20 },
  },
  required: ['levelId', 'nome'],
  additionalProperties: false,
};

function paredeCobrindo(paredes: readonly Wall[], a: Vec2, b: Vec2): Wall | undefined {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1e-6) return undefined;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  for (const w of paredes) {
    if (Math.abs(w.sag ?? 0) > 1e-4) continue;
    const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (Lw + 1e-4 < L) continue;
    const uw = { x: (w.b.x - w.a.x) / Lw, y: (w.b.y - w.a.y) / Lw };
    if (Math.abs(u.x * uw.y - u.y * uw.x) > 1e-3) continue;
    const pa = { x: a.x - w.a.x, y: a.y - w.a.y };
    const pb = { x: b.x - w.a.x, y: b.y - w.a.y };
    const latA = Math.abs(pa.x * uw.y - pa.y * uw.x);
    const latB = Math.abs(pb.x * uw.y - pb.y * uw.x);
    if (latA > 1e-3 || latB > 1e-3) continue;
    const ta = pa.x * uw.x + pa.y * uw.y;
    const tb = pb.x * uw.x + pb.y * uw.y;
    if (Math.min(ta, tb) >= -1e-3 && Math.max(ta, tb) <= Lw + 1e-3) return w;
  }
  return undefined;
}

function anelDoAmbiente(params: Readonly<Record<string, JsonValue>>): Vec2[] {
  const temRet = params.largura !== undefined || params.profundidade !== undefined || params.origem !== undefined;
  const temContorno = params.contorno !== undefined;
  if (temRet && temContorno) {
    throw new ActionError('invalid_params', 'informe largura/profundidade OU contorno, não ambos');
  }
  if (temContorno) return contorno(params.contorno, 'contorno');
  const largura = numeroOpcional(params.largura, 'largura');
  const profundidade = numeroOpcional(params.profundidade, 'profundidade');
  if (largura === undefined || profundidade === undefined) {
    throw new ActionError('invalid_params', 'informe "largura" e "profundidade" (ou "contorno")');
  }
  if (largura < 0.4 || profundidade < 0.4) {
    throw new ActionError('invalid_params', 'largura e profundidade do ambiente devem ser >= 0,4 m');
  }
  const orig = params.origem === undefined ? { x: 0, y: 0 } : ponto(params.origem, 'origem');
  return [
    { x: orig.x, y: orig.y },
    { x: orig.x + largura, y: orig.y },
    { x: orig.x + largura, y: orig.y + profundidade },
    { x: orig.x, y: orig.y + profundidade },
  ];
}

function criarAmbienteCompleto(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const nome = texto(params.nome, 'nome').trim();
  if (!nome) throw new ActionError('invalid_params', '"nome" não pode ser vazio');

  const anel = anelDoAmbiente(params);
  const paredeTipoId = tipoDe(p.wallTypes, params.paredeTipoId, 'paredeTipoId', 'tipo de parede');
  const altura = numeroOpcional(params.altura, 'altura') ?? p.defaults.wallHeight;
  const comPiso = booleano(params.comPiso, 'comPiso', true);
  const comForro = booleano(params.comForro, 'comForro', true);
  const alturaForro = numeroOpcional(params.alturaForro, 'alturaForro');

  const temLaje = Object.values(p.elements).some((e) => isSlab(e) && e.levelId === nivel.id);
  const sobreLaje = params.sobreLaje === undefined ? temLaje : booleano(params.sobreLaje, 'sobreLaje', temLaje);
  const pisoPadrao = sobreLaje && p.floorTypes.ft_acab ? 'ft_acab' : undefined;
  const pisoTipoId = comPiso
    ? tipoDe(p.floorTypes, params.pisoTipoId ?? pisoPadrao, 'pisoTipoId', 'tipo de piso')
    : null;
  const forroTipoId = comForro
    ? tipoDe(p.ceilingTypes, params.forroTipoId, 'forroTipoId', 'tipo de forro')
    : null;

  const sim = structuredClone(p);
  const commands: Command[] = [];
  const paredeIds: string[] = [];
  const paredesReutilizadas: string[] = [];

  for (let i = 0; i < anel.length; i++) {
    const a = anel[i]!;
    const b = anel[(i + 1) % anel.length]!;
    const existente = paredeCobrindo(wallsOnLevel(sim, nivel.id), a, b);
    if (existente) {
      paredesReutilizadas.push(existente.id);
      continue;
    }
    const wall = makeWall({ id: ctx.newId('w'), typeId: paredeTipoId, levelId: nivel.id, a, b, height: altura });
    const conflito = wallConflict(sim, wall);
    if (conflito) {
      throw new ActionError('invalid_params', `parede do ambiente conflita com parede "${conflito.wall.id}" (sobreposição ${formatQuantity(unitsOf(p), 'length', conflito.overlap.length)})`, {
        conflictWallId: conflito.wall.id,
      });
    }
    const cmd: Command = { type: 'addWall', wall };
    applyCommand(sim, cmd);
    commands.push(cmd);
    paredeIds.push(wall.id);
  }

  const pt = interiorPoint([anel]);
  if (!pt) throw new ActionError('invalid_params', 'contorno do ambiente não possui ponto interior válido');

  const room = makeRoom({
    id: ctx.newId('rm'),
    levelId: nivel.id,
    name: nome,
    number: String(nextRoomNumber(sim, nivel.id)),
    point: pt,
  });
  const roomCmd: Command = { type: 'addRoom', room };
  applyCommand(sim, roomCmd);
  commands.push(roomCmd);

  const sala = resolveRooms(sim, nivel.id).find((r) => r.roomId === room.id);
  if (!sala || !sala.polygon || sala.problem !== null) {
    throw new ActionError('invalid_params', `as paredes não formaram um circuito fechado para "${nome}" (${sala?.problem ?? 'sem contorno'})`);
  }

  const boundary = semFechamento(sala.polygon[0]!);
  const holes = sala.polygon.slice(1).map(semFechamento);

  let pisoId: string | null = null;
  if (comPiso && pisoTipoId) {
    const espPiso = sobreLaje ? floorTypeThickness(sim.floorTypes[pisoTipoId]!) : 0;
    const floor = makeFloor({
      id: ctx.newId('fl'),
      typeId: pisoTipoId,
      levelId: nivel.id,
      boundary,
      ...(holes.length ? { holes } : {}),
      ...(sobreLaje ? { heightOffset: espPiso } : {}),
    });
    const cmd: Command = { type: 'addFloor', floor };
    applyCommand(sim, cmd);
    commands.push(cmd);
    pisoId = floor.id;
  }

  let forroId: string | null = null;
  if (comForro && forroTipoId) {
    const ceiling = makeCeiling({
      id: ctx.newId('cl'),
      typeId: forroTipoId,
      levelId: nivel.id,
      boundary,
      roomId: room.id,
      ...(holes.length ? { holes } : {}),
      ...(alturaForro !== undefined ? { heightOffset: alturaForro } : {}),
    });
    const cmd: Command = { type: 'addCeiling', ceiling };
    applyCommand(sim, cmd);
    commands.push(cmd);
    forroId = ceiling.id;
  }

  afirmarSemErrosNovos(p, sim, `o ambiente "${nome}"`);

  return {
    commands,
    result: {
      ambienteId: room.id,
      nome,
      area: sala.area,
      paredeIds,
      paredesReutilizadas,
      pisoId,
      forroId,
      sobreLaje,
    },
  };
}

/** Ação composta para criar ambiente completo em uma chamada. */
export const completeRoomActions: readonly ActionDef[] = [
  {
    id: 'ambiente.completo',
    group: 'model',
    title: { pt: 'Criar ambiente completo', en: 'Create complete room' },
    description: {
      pt: 'Cria um ambiente fechado com paredes pelo eixo (reaproveitando paredes existentes), Room, piso na face interna (sobre laje se houver) e forro vinculado em uma única ação.',
      en: 'Creates an enclosed room with axis walls (reusing coincident walls), Room, inner-face floor (resting on slab if present) and linked ceiling in one call.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarAmbienteCompleto,
  },
];
