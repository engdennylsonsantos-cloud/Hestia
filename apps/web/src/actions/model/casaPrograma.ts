/**
 * Ação `casa.criar`: gera uma casa completa a partir de um programa de necessidades (quartos, suítes, banheiros,
 * cozinha integrada/separada, lavanderia e telhado opcional). Toda a geometria — paredes externas e internas sem
 * sobreposição, ambientes fechados, laje pelo perímetro externo, pisos sobre a laje pela face interna, forros,
 * portas por regra e janelas sem conflito — é resolvida pelo programa usando o motor do Hestia.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import { outerPerimeter, resolveRooms } from '@hestia/engine';
import {
  floorTypeThickness,
  levelAbove,
  makeCeiling,
  makeFloor,
  makeRoof,
  makeRoom,
  makeSlab,
  makeWall,
  openingType,
  openingTypeById,
  openingsOfWall,
  wallLength,
  wallThicknessOf,
  wallType,
  wallConflict,
  type Command,
  type Opening,
  type OpeningType,
  type Project,
  type RoofShape,
  type Wall,
} from '@hestia/model';
import { interiorPoint, nextRoomNumber } from '@hestia/tools';
import {
  PONTO_SCHEMA,
  afirmarSemErrosNovos,
  applyCommand,
  booleano,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  semFechamento,
  texto,
  tipoDe,
} from './common.ts';
import { planejarCasa } from './layoutCasa.ts';
import { resolverPosicaoPorta } from './portaRegra.ts';

const FORMAS_TELHADO: readonly RoofShape[] = ['gable', 'hip', 'shed'];

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    origem: { ...PONTO_SCHEMA, description: { pt: 'Canto inferior esquerdo da casa (m); padrão {x:0, y:0}.', en: 'House origin (m).' } },
    quartos: { type: 'number', minimum: 1, maximum: 4, description: { pt: 'Total de quartos (inclui suítes); padrão 2.', en: 'Total bedrooms (default 2).' } },
    suites: { type: 'number', minimum: 0, maximum: 4, description: { pt: 'Quantidade de suítes; padrão 0.', en: 'Suites count (default 0).' } },
    banheiros: { type: 'number', minimum: 1, maximum: 4, description: { pt: 'Total de banheiros (inclui suítes); padrão >= 1.', en: 'Total bathrooms.' } },
    cozinhaIntegrada: { type: 'boolean', description: { pt: 'Integrar sala e cozinha; padrão false.', en: 'Open-plan living/kitchen (default false).' } },
    lavanderia: { type: 'boolean', description: { pt: 'Incluir área de serviço; padrão false.', en: 'Include laundry (default false).' } },
    largura: { type: 'number', minimum: 3, maximum: 200, description: { pt: 'Largura total externa por eixo (m); ausente = automático.', en: 'Total width (m).' } },
    profundidade: { type: 'number', minimum: 5, maximum: 200, description: { pt: 'Profundidade total por eixo (m); ausente = automático.', en: 'Total depth (m).' } },
    altura: { type: 'number', minimum: 1.5, maximum: 20, description: { pt: 'Altura das paredes (m); ausente = padrão do projeto.', en: 'Wall height (m).' } },
    paredeExternaTipoId: { type: 'string', minLength: 1 },
    paredeInternaTipoId: { type: 'string', minLength: 1 },
    lajeTipoId: { type: 'string', minLength: 1 },
    pisoTipoId: { type: 'string', minLength: 1 },
    comForro: { type: 'boolean', description: { pt: 'Criar forros nos ambientes (padrão true).', en: 'Create ceilings (default true).' } },
    forroTipoId: { type: 'string', minLength: 1 },
    telhado: { type: 'boolean', description: { pt: 'Incluir cobertura e anexar topo das paredes (padrão false).', en: 'Add roof and attach walls (default false).' } },
    telhadoForma: { type: 'string', enum: [...FORMAS_TELHADO], description: { pt: 'Forma do telhado: gable, hip ou shed.', en: 'Roof shape.' } },
    telhadoTipoId: { type: 'string', minLength: 1 },
  },
  required: ['levelId'],
  additionalProperties: false,
};

function escolherTipoAbertura(p: Project, candidatos: readonly string[], kind: 'door' | 'window', fallbackId: string): OpeningType {
  for (const id of candidatos) {
    const t = openingTypeById(p, id);
    if (t && t.kind === kind) return t;
  }
  const fb = openingTypeById(p, fallbackId);
  if (fb && fb.kind === kind) return fb;
  const primeiro = Object.values(p.openingTypes).find((t) => t.kind === kind);
  if (!primeiro) throw new ActionError('invalid_params', `o projeto não possui tipo de ${kind === 'door' ? 'porta' : 'janela'}`);
  return openingTypeById(p, primeiro.id)!;
}

function posicionarJanelaNoLivre(p: Project, host: Wall, candidatos: readonly OpeningType[]): { tipo: OpeningType; offset: number } | null {
  const L = wallLength(host);
  const esp = wallThicknessOf(wallType(p, host));
  const margemCanto = esp / 2 + 0.15;
  const ocupados: Array<{ de: number; ate: number }> = [
    { de: 0, ate: Math.min(L, margemCanto) },
    { de: Math.max(0, L - margemCanto), ate: L },
  ];
  for (const o of openingsOfWall(p, host.id)) {
    const w = openingType(p, o).width;
    ocupados.push({ de: Math.max(0, o.offset - w / 2 - 0.15), ate: Math.min(L, o.offset + w / 2 + 0.15) });
  }
  ocupados.sort((a, b) => a.de - b.de);
  const livres: Array<{ lo: number; hi: number }> = [];
  let cursor = 0;
  for (const o of ocupados) {
    if (o.de > cursor + 1e-4) livres.push({ lo: cursor, hi: o.de });
    cursor = Math.max(cursor, o.ate);
  }
  if (L > cursor + 1e-4) livres.push({ lo: cursor, hi: L });
  const melhor = livres.reduce<{ lo: number; hi: number } | null>(
    (acc, span) => (!acc || span.hi - span.lo > acc.hi - acc.lo ? span : acc),
    null,
  );
  if (!melhor) return null;
  const espaco = melhor.hi - melhor.lo;
  for (const tipo of candidatos) {
    if (espaco >= tipo.width + 0.04) {
      return { tipo, offset: (melhor.lo + melhor.hi) / 2 };
    }
  }
  return null;
}

function tipoParedeSegura(p: Project, valor: JsonValue | undefined, preferido: string, campo: string): string {
  const padrao = valor === undefined && p.wallTypes[preferido] ? preferido : undefined;
  return tipoDe(p.wallTypes, valor ?? padrao, campo, 'tipo de parede');
}

function criarCasa(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const origem = params.origem === undefined ? { x: 0, y: 0 } : ponto(params.origem, 'origem');
  const quartos = numeroOpcional(params.quartos, 'quartos') ?? 2;
  const suites = numeroOpcional(params.suites, 'suites') ?? 0;
  const banheiros = numeroOpcional(params.banheiros, 'banheiros') ?? Math.max(1, suites);
  const cozinhaIntegrada = booleano(params.cozinhaIntegrada, 'cozinhaIntegrada', false);
  const lavanderia = booleano(params.lavanderia, 'lavanderia', false);
  const comForro = booleano(params.comForro, 'comForro', true);
  const comTelhado = booleano(params.telhado, 'telhado', false);
  const largura = numeroOpcional(params.largura, 'largura');
  const profundidade = numeroOpcional(params.profundidade, 'profundidade');
  const altura = numeroOpcional(params.altura, 'altura') ?? p.defaults.wallHeight;

  const planta = planejarCasa({ origem, quartos, suites, banheiros, cozinhaIntegrada, lavanderia, largura, profundidade });

  const extWallTypeId = tipoParedeSegura(p, params.paredeExternaTipoId, p.defaults.wallTypeId, 'paredeExternaTipoId');
  const intWallTypeId = tipoParedeSegura(p, params.paredeInternaTipoId, 'wt_alv9', 'paredeInternaTipoId');
  const lajeTipoId = tipoDe(p.slabTypes, params.lajeTipoId ?? (p.slabTypes.ls_mac12 ? 'ls_mac12' : undefined), 'lajeTipoId', 'tipo de laje');
  const pisoTipoId = tipoDe(p.floorTypes, params.pisoTipoId ?? (p.floorTypes.ft_acab ? 'ft_acab' : undefined), 'pisoTipoId', 'tipo de piso');
  const forroTipoId = comForro ? tipoDe(p.ceilingTypes, params.forroTipoId, 'forroTipoId', 'tipo de forro') : null;

  let telhadoForma: RoofShape = 'gable';
  if (params.telhadoForma !== undefined) {
    const f = texto(params.telhadoForma, 'telhadoForma');
    if (!(FORMAS_TELHADO as readonly string[]).includes(f)) {
      throw new ActionError('invalid_params', `"telhadoForma" inválido: "${f}"`);
    }
    telhadoForma = f as RoofShape;
  }
  const telhadoTipoId = comTelhado ? tipoDe(p.roofTypes, params.telhadoTipoId, 'telhadoTipoId', 'tipo de telhado') : null;

  const sim = structuredClone(p);
  const commands: Command[] = [];
  const paredePorChave = new Map<string, Wall>();

  for (const pw of planta.paredes) {
    const wall = makeWall({
      id: ctx.newId('w'),
      typeId: pw.externa ? extWallTypeId : intWallTypeId,
      levelId: nivel.id,
      a: pw.a,
      b: pw.b,
      height: altura,
    });
    const conflito = wallConflict(sim, wall);
    if (conflito) {
      throw new ActionError('invalid_params', `parede da casa conflita com parede existente "${conflito.wall.id}"`);
    }
    const cmd: Command = { type: 'addWall', wall };
    applyCommand(sim, cmd);
    commands.push(cmd);
    paredePorChave.set(pw.chave, sim.elements[wall.id] as Wall);
  }

  const roomPorChave = new Map<string, string>();
  for (const amb of planta.ambientes) {
    const room = makeRoom({
      id: ctx.newId('rm'),
      levelId: nivel.id,
      name: amb.nome,
      number: String(nextRoomNumber(sim, nivel.id)),
      point: { x: (amb.x0 + amb.x1) / 2, y: (amb.y0 + amb.y1) / 2 },
    });
    const cmd: Command = { type: 'addRoom', room };
    applyCommand(sim, cmd);
    commands.push(cmd);
    roomPorChave.set(amb.chave, room.id);
  }

  const perimetro = outerPerimeter(sim, nivel.id);
  if (!perimetro) {
    throw new ActionError('invalid_params', 'não foi possível extrair o perímetro externo da casa gerada');
  }
  const contornoLaje = semFechamento(perimetro);
  const semente = interiorPoint([contornoLaje]);
  const slab = makeSlab({
    id: ctx.newId('sl'),
    typeId: lajeTipoId,
    levelId: nivel.id,
    boundary: contornoLaje,
    ...(semente ? { outlineSource: { mode: 'perimeter' as const, seed: semente, linked: true, reference: 'base' as const } } : {}),
  });
  const slabCmd: Command = { type: 'addSlab', slab };
  applyCommand(sim, slabCmd);
  commands.push(slabCmd);

  const resolvidos = resolveRooms(sim, nivel.id);
  const espPiso = floorTypeThickness(sim.floorTypes[pisoTipoId]!);
  const ambientesResumo: Array<{ id: string; nome: string; area: number }> = [];
  const pisoIds: string[] = [];
  const forroIds: string[] = [];

  for (const amb of planta.ambientes) {
    const roomId = roomPorChave.get(amb.chave)!;
    const sala = resolvidos.find((r) => r.roomId === roomId);
    if (!sala || !sala.polygon || sala.problem !== null) {
      throw new ActionError('invalid_params', `o ambiente "${amb.nome}" não fechou circuito válido (${sala?.problem ?? 'sem polígono'})`);
    }
    ambientesResumo.push({ id: roomId, nome: amb.nome, area: sala.area });
    const boundary = semFechamento(sala.polygon[0]!);
    const holes = sala.polygon.slice(1).map(semFechamento);

    const floor = makeFloor({
      id: ctx.newId('fl'),
      typeId: pisoTipoId,
      levelId: nivel.id,
      boundary,
      ...(holes.length ? { holes } : {}),
      heightOffset: espPiso,
    });
    const flCmd: Command = { type: 'addFloor', floor };
    applyCommand(sim, flCmd);
    commands.push(flCmd);
    pisoIds.push(floor.id);

    if (comForro && forroTipoId) {
      const ceiling = makeCeiling({
        id: ctx.newId('cl'),
        typeId: forroTipoId,
        levelId: nivel.id,
        boundary,
        roomId,
        ...(holes.length ? { holes } : {}),
      });
      const clCmd: Command = { type: 'addCeiling', ceiling };
      applyCommand(sim, clCmd);
      commands.push(clCmd);
      forroIds.push(ceiling.id);
    }
  }

  const tipoPortaPorPreferencia: Record<'entrada' | 'interna' | 'banho' | 'vao', OpeningType> = {
    entrada: escolherTipoAbertura(sim, ['ot_p90', 'ot_p80'], 'door', p.defaults.doorTypeId),
    interna: escolherTipoAbertura(sim, ['ot_p80', 'ot_p70'], 'door', p.defaults.doorTypeId),
    banho: escolherTipoAbertura(sim, ['ot_p70', 'ot_p80'], 'door', p.defaults.doorTypeId),
    vao: escolherTipoAbertura(sim, ['ot_vao90', 'ot_p80'], 'door', p.defaults.doorTypeId),
  };

  const portaIds: string[] = [];
  for (const pd of planta.portas) {
    const wall = paredePorChave.get(pd.paredeChave);
    const roomId = roomPorChave.get(pd.ambienteDestino);
    if (!wall || !roomId) continue;
    const tipo = tipoPortaPorPreferencia[pd.tipoPreferido];
    const res = resolverPosicaoPorta(sim, wall, tipo, {
      openingId: ctx.newId('o'),
      alinhamento: pd.alinhamento,
      afastamento: pd.afastamento,
      abrirPara: 'ambiente',
      ambienteId: roomId,
      dobradica: 'parede_proxima',
    });
    const cmd: Command = { type: 'addOpening', opening: res.opening };
    applyCommand(sim, cmd);
    commands.push(cmd);
    portaIds.push(res.opening.id);
  }

  const janelasSala = [
    escolherTipoAbertura(sim, ['ot_j150'], 'window', p.defaults.windowTypeId),
    escolherTipoAbertura(sim, ['ot_j120'], 'window', p.defaults.windowTypeId),
    escolherTipoAbertura(sim, ['ot_j60'], 'window', p.defaults.windowTypeId),
  ];
  const janelasPadrao = [
    escolherTipoAbertura(sim, ['ot_j120'], 'window', p.defaults.windowTypeId),
    escolherTipoAbertura(sim, ['ot_j60'], 'window', p.defaults.windowTypeId),
  ];
  const janelasBanho = [escolherTipoAbertura(sim, ['ot_j60', 'ot_jb80'], 'window', p.defaults.windowTypeId)];

  const janelaIds: string[] = [];
  for (const jn of planta.janelas) {
    const wall = paredePorChave.get(jn.paredeChave);
    if (!wall) continue;
    const candidatos = jn.tipoPreferido === 'banho' ? janelasBanho : jn.tipoPreferido === 'sala' ? janelasSala : janelasPadrao;
    const colocada = posicionarJanelaNoLivre(sim, wall, candidatos);
    if (!colocada) continue;
    const opening: Opening = {
      id: ctx.newId('o'),
      kind: 'window',
      typeId: colocada.tipo.id,
      hostId: wall.id,
      offset: colocada.offset,
      flipHand: false,
      flipFacing: false,
      sillOverride: null,
      mark: '',
    };
    const cmd: Command = { type: 'addOpening', opening };
    applyCommand(sim, cmd);
    commands.push(cmd);
    janelaIds.push(opening.id);
  }

  let telhadoId: string | null = null;
  if (comTelhado && telhadoTipoId) {
    const topo = levelAbove(sim, nivel.id);
    const roofLevelId = topo && topo.elevation >= nivel.elevation + altura ? topo.id : nivel.id;
    const roofHeightOffset = roofLevelId === nivel.id ? altura : 0;
    const roof = makeRoof({
      id: ctx.newId('rf'),
      typeId: telhadoTipoId,
      levelId: roofLevelId,
      boundary: contornoLaje,
      shape: telhadoForma,
      edgeOverhangs: contornoLaje.map(() => 0.5),
      heightOffset: roofHeightOffset,
    });
    const rfCmd: Command = { type: 'addRoof', roof };
    applyCommand(sim, rfCmd);
    commands.push(rfCmd);
    telhadoId = roof.id;

    const patchWalls: Command = {
      type: 'updateElements',
      ids: [...paredePorChave.values()].map((w) => w.id),
      patch: { attachTopToRoof: true },
    };
    applyCommand(sim, patchWalls);
    commands.push(patchWalls);
  }

  afirmarSemErrosNovos(p, sim, 'a casa gerada');

  return {
    commands,
    result: {
      largura: planta.largura,
      profundidade: planta.profundidade,
      paredes: [...paredePorChave.values()].map((w) => w.id),
      ambientes: ambientesResumo,
      lajeId: slab.id,
      pisos: pisoIds,
      forros: forroIds,
      portas: portaIds,
      janelas: janelaIds,
      ...(telhadoId ? { telhadoId } : {}),
    },
  };
}

/** Ação de alto nível para criar uma casa completa a partir de um programa arquitetônico. */
export const houseActions: readonly ActionDef[] = [
  {
    id: 'casa.criar',
    group: 'model',
    title: { pt: 'Criar casa a partir de programa', en: 'Create house from program' },
    description: {
      pt: 'Gera uma residência térrea completa a partir de parâmetros do programa (quartos, suítes, banheiros, cozinha integrada, lavanderia, telhado): paredes externas/internas fechadas, ambientes, laje no perímetro externo, pisos sobre a laje, forros, portas posicionadas por regra e janelas.',
      en: 'Generates a complete single-story house from a room program with closed walls, rooms, outer-perimeter slab, inner-face floors/ceilings, rule-placed doors and windows.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarCasa,
  },
];
