/**
 * Ações de terreno e de região de terreno (docs/ia/PLANO.md §5, frente a6-site).
 *
 * `terreno.criar` monta o `Terrain` completo a partir das FONTES (pontos soltos, curvas de nível, quebras e borda): o
 * modelo guarda as fontes, não a malha triangulada — quem triangula é o kernel, como no importador de terreno.
 * `terreno.regiao.criar` cria a região no terreno existente. Nada é aplicado aqui.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  defaultTerrainTypeIdOf,
  MATERIAL_TERRENO_PADRAO,
  materialDeTerrenoConhecido,
  makeTerrain,
  makeTerrainRegion,
  normalizarBorda,
  normalizarContorno,
  terrainIssue,
  terrainRegionIssue,
  terrainTypesOf,
  type CurvaTerreno,
  type PapelRegiaoTerreno,
  type Project,
  type QuebraTerreno,
} from '@hestia/model';
import {
  CONTORNO_SCHEMA,
  PONTO_SCHEMA,
  booleano,
  contorno,
  corDe,
  inteiro,
  lerProjeto,
  nivelDoPedido,
  numero,
  numeroOpcional,
  objeto,
  plano,
  ponto,
  texto,
  textoOpcional,
} from './common.ts';

const PONTO3D_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
    z: { type: 'number' },
  },
  required: ['x', 'y', 'z'],
  additionalProperties: false,
};

const CURVA_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    z: { type: 'number', minimum: -10_000, maximum: 10_000 },
    pontos: { type: 'array', items: PONTO_SCHEMA, minItems: 2 },
    fechada: { type: 'boolean' },
  },
  required: ['z', 'pontos'],
  additionalProperties: false,
};

const QUEBRA_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    pontos: { type: 'array', items: PONTO3D_SCHEMA, minItems: 2 },
  },
  required: ['pontos'],
  additionalProperties: false,
};

const PAPEIS: readonly PapelRegiaoTerreno[] = ['subdivisao', 'plataforma', 'nivelada'];

const PARAMS_CRIAR: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    tipoId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Tipo de terreno; ausente = o padrão do projeto.', en: 'Terrain type; absent = project default.' },
    },
    nome: { type: 'string', minLength: 1, maxLength: 80 },
    pontos: {
      type: 'array',
      description: { pt: 'Pontos cotados do levantamento (x, y, z absolutos no projeto).', en: 'Survey spot points (absolute x, y, z in the project).' },
      items: PONTO3D_SCHEMA,
      minItems: 3,
    },
    curvas: { type: 'array', items: CURVA_SCHEMA, maxItems: 20_000 },
    quebras: { type: 'array', items: QUEBRA_SCHEMA, maxItems: 5_000 },
    borda: { type: 'array', items: PONTO_SCHEMA, minItems: 3 },
    intervaloCurvas: { type: 'number', minimum: 0.05, maximum: 10_000 },
    mestraCada: { type: 'number', minimum: 1, maximum: 100 },
    espessuraBase: { type: 'number', minimum: 0.1, maximum: 100 },
    mostrarExistente: { type: 'boolean' },
    materialId: { type: 'string', minLength: 1 },
    cor: { type: 'string', minLength: 7, maxLength: 7 },
  },
  required: ['pontos'],
  additionalProperties: false,
};

const PARAMS_REGIAO: ParamSchema = {
  type: 'object',
  properties: {
    terrenoId: { type: 'string', minLength: 1 },
    papel: { type: 'string', enum: [...PAPEIS] },
    nome: { type: 'string', minLength: 1, maxLength: 80 },
    contorno: CONTORNO_SCHEMA,
    cota: { type: 'number', minimum: -10_000, maximum: 10_000 },
    inclinacao: { type: 'number', minimum: 0, maximum: 1 },
    direcao: { type: 'number' },
    taludeCorte: { type: 'number', minimum: 0, maximum: 10 },
    taludeAterro: { type: 'number', minimum: 0, maximum: 10 },
    permeavel: { type: 'boolean' },
    materialId: { type: 'string', minLength: 1 },
    cor: { type: 'string', minLength: 7, maxLength: 7 },
  },
  required: ['terrenoId', 'papel', 'contorno'],
  additionalProperties: false,
};

interface Ponto3d {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function ponto3d(valor: JsonValue | undefined, campo: string): Ponto3d {
  const o = objeto(valor, campo);
  return { x: numero(o.x, `${campo}.x`), y: numero(o.y, `${campo}.y`), z: numero(o.z, `${campo}.z`) };
}

function lista3d(valor: JsonValue | undefined, campo: string): number[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', `"${campo}" deve ser uma lista de pontos`);
  return valor.flatMap((item, i) => {
    const p = ponto3d(item, `${campo}[${i}]`);
    return [p.x, p.y, p.z];
  });
}

/** Polilinha em planta (curva de nível): 2 ou mais pontos, sem exigir área. */
function listaPlano(valor: JsonValue | undefined, campo: string): number[] {
  if (!Array.isArray(valor) || valor.length < 2) {
    throw new ActionError('invalid_params', `"${campo}" precisa de pelo menos 2 pontos`);
  }
  return valor.flatMap((item, i) => {
    const p = ponto(item, `${campo}[${i}]`);
    return [p.x, p.y];
  });
}

function curvasDe(valor: JsonValue | undefined): CurvaTerreno[] {
  if (valor === undefined) return [];
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', '"curvas" deve ser uma lista');
  return valor.map((item, i) => {
    const o = objeto(item, `curvas[${i}]`);
    return {
      z: numero(o.z, `curvas[${i}].z`),
      xy: listaPlano(o.pontos, `curvas[${i}].pontos`),
      fechada: booleano(o.fechada, `curvas[${i}].fechada`, false),
    };
  });
}

function quebrasDe(valor: JsonValue | undefined): QuebraTerreno[] {
  if (valor === undefined) return [];
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', '"quebras" deve ser uma lista');
  return valor.map((item, i) => {
    const o = objeto(item, `quebras[${i}]`);
    if (!Array.isArray(o.pontos) || o.pontos.length < 2) {
      throw new ActionError('invalid_params', `"quebras[${i}].pontos" precisa de pelo menos 2 pontos`);
    }
    return { xyz: lista3d(o.pontos, `quebras[${i}].pontos`) };
  });
}

function materialDe(p: Pick<Project, 'materials'>, valor: JsonValue | undefined, campo: string): string | undefined {
  if (valor === undefined) return undefined;
  const id = texto(valor, campo);
  if (!materialDeTerrenoConhecido(p, id)) throw new ActionError('not_found', `material inexistente: "${id}"`, { [campo]: id });
  return id;
}

function tipoTerrenoDe(p: Project, valor: JsonValue | undefined): string {
  const tipos = terrainTypesOf(p.settings);
  const id = valor === undefined ? defaultTerrainTypeIdOf(p.settings) : texto(valor, 'tipoId');
  if (!tipos.some((tipo) => tipo.id === id)) {
    throw new ActionError('not_found', `tipo de terreno inexistente: "${id}"`, { tipoId: id });
  }
  return id;
}

function criarTerreno(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDoPedido(p, params.levelId);
  const tipoId = tipoTerrenoDe(p, params.tipoId);
  const pontos = lista3d(params.pontos, 'pontos');
  const curvas = curvasDe(params.curvas);
  const quebras = quebrasDe(params.quebras);
  const borda = params.borda === undefined ? undefined : normalizarBorda(plano(contorno(params.borda, 'borda')));
  const materialId = materialDe(p, params.materialId, 'materialId');
  const intervaloCurvas = numeroOpcional(params.intervaloCurvas, 'intervaloCurvas');
  const mestraCada = params.mestraCada === undefined ? undefined : inteiro(params.mestraCada, 'mestraCada', 1, 100);
  const espessuraBase = numeroOpcional(params.espessuraBase, 'espessuraBase');
  const nome = textoOpcional(params.nome, 'nome')?.trim();

  const terreno = makeTerrain({
    id: ctx.newId('tn'),
    levelId: nivel.id,
    tipoId,
    pontos,
    curvas,
    quebras,
    ...(nome ? { name: nome } : {}),
    ...(borda ? { borda } : {}),
    ...(intervaloCurvas !== undefined ? { intervaloCurvas } : {}),
    ...(mestraCada !== undefined ? { mestraCada } : {}),
    ...(espessuraBase !== undefined ? { espessuraBase } : {}),
    ...(params.mostrarExistente !== undefined ? { mostrarExistente: booleano(params.mostrarExistente, 'mostrarExistente', false) } : {}),
    materialId: materialId ?? MATERIAL_TERRENO_PADRAO,
    ...(params.cor !== undefined ? { color: corDe(params.cor, 'cor') } : {}),
  });
  const problema = terrainIssue({ ...terreno, order: 0 });
  if (problema) throw new ActionError('invalid_params', problema);
  return { commands: [{ type: 'addTerrain', terrain: terreno }], result: { id: terreno.id } };
}

function criarRegiao(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p = lerProjeto(ctx);
  const terrenoId = texto(params.terrenoId, 'terrenoId');
  const dono = p.elements[terrenoId];
  if (!dono || dono.kind !== 'terrain') {
    throw new ActionError('not_found', `terreno inexistente: "${terrenoId}"`, { terrenoId });
  }
  const papel = texto(params.papel, 'papel');
  if (!PAPEIS.includes(papel as PapelRegiaoTerreno)) {
    throw new ActionError('invalid_params', `"papel" inválido: "${papel}"`, { papel });
  }
  const materialId = materialDe(p, params.materialId, 'materialId');
  const nome = textoOpcional(params.nome, 'nome')?.trim();
  const cota = numeroOpcional(params.cota, 'cota');
  const inclinacao = numeroOpcional(params.inclinacao, 'inclinacao');
  const direcao = numeroOpcional(params.direcao, 'direcao');
  const taludeCorte = numeroOpcional(params.taludeCorte, 'taludeCorte');
  const taludeAterro = numeroOpcional(params.taludeAterro, 'taludeAterro');

  const regiao = makeTerrainRegion({
    id: ctx.newId('rg'),
    levelId: dono.levelId,
    terrenoId,
    contorno: normalizarContorno(contorno(params.contorno)),
    papel: papel as PapelRegiaoTerreno,
    ...(nome ? { name: nome } : {}),
    ...(cota !== undefined ? { cota } : {}),
    ...(inclinacao !== undefined ? { inclinacao } : {}),
    ...(direcao !== undefined ? { direcao } : {}),
    ...(taludeCorte !== undefined ? { taludeCorte } : {}),
    ...(taludeAterro !== undefined ? { taludeAterro } : {}),
    ...(params.permeavel !== undefined ? { permeavel: booleano(params.permeavel, 'permeavel', false) } : {}),
    ...(materialId !== undefined ? { materialId } : {}),
    ...(params.cor !== undefined ? { color: corDe(params.cor, 'cor') } : {}),
  });
  const problema = terrainRegionIssue({ ...regiao, order: 0 }, p);
  if (problema) throw new ActionError('invalid_params', problema);
  return { commands: [{ type: 'addTerrainRegion', regiao }], result: { id: regiao.id } };
}

/** Ações de terreno e de região registradas no host. */
export const terrenoActions: readonly ActionDef[] = [
  {
    id: 'terreno.criar',
    group: 'project',
    title: { pt: 'Criar terreno', en: 'Create terrain' },
    description: {
      pt: 'Cria o terreno a partir das fontes (pontos, curvas, quebras e borda). A malha é calculada pelo kernel.',
      en: 'Creates the terrain from its sources (points, contours, breaklines and boundary). The mesh is built by the kernel.',
    },
    params: PARAMS_CRIAR,
    headless: true,
    mutates: true,
    run: criarTerreno,
  },
  {
    id: 'terreno.regiao.criar',
    group: 'project',
    title: { pt: 'Criar região de terreno', en: 'Create terrain region' },
    description: {
      pt: 'Cria uma subdivisão, plataforma ou área nivelada no terreno informado.',
      en: 'Creates a subdivision, platform or leveled area on the given terrain.',
    },
    params: PARAMS_REGIAO,
    headless: true,
    mutates: true,
    run: criarRegiao,
  },
];
