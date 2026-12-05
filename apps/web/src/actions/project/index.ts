/**
 * Ações de projeto (docs/ia/PLANO.md §6, frente a1): níveis, nome, unidades e padrões.
 *
 * São headless: devolvem comandos do modelo (`upsertLevel`, `setProjectName`, `setSettings`, `setDefaults`) e quem
 * aplica é o host, pelo caminho único de escrita (ensaio → prévia → apply atômico). Nada aqui abre diálogo nem
 * escreve no projeto.
 */

import {
  ActionError,
  type ActionContext,
  type ActionDef,
  type ActionResult,
  type JsonValue,
  type ParamSchema,
} from '@hestia/action-api';
import {
  AREA_UNITS,
  DENOMINATORS,
  LENGTH_UNITS,
  VOLUME_UNITS,
  isRamp,
  isStair,
  levelAbove,
  makeLevel,
  type Level,
  type OpeningType,
  type Project,
  type ProjectDefaults,
  type ProjectSettings,
  type QuantityFormat,
  type UnitsSettings,
  type WallType,
} from '@hestia/model';

/** Recorte do projeto que estas ações leem. O host entrega o projeto como dado opaco (`ProjectSnapshot`). */
interface Projeto {
  readonly name: string;
  readonly levels: readonly Level[];
  readonly settings: ProjectSettings;
  readonly defaults: ProjectDefaults;
  readonly wallTypes: Readonly<Record<string, WallType>>;
  readonly openingTypes: Readonly<Record<string, OpeningType>>;
}

type JsonObject = Readonly<Record<string, JsonValue>>;

function lerProjeto(ctx: ActionContext): Projeto {
  return ctx.read() as unknown as Projeto;
}

function texto(valor: JsonValue | undefined, campo: string): string {
  if (typeof valor !== 'string') throw new ActionError('invalid_params', `"${campo}" deve ser texto`);
  return valor;
}

function numero(valor: JsonValue | undefined, campo: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new ActionError('invalid_params', `"${campo}" deve ser um número finito`);
  }
  return valor;
}

function objeto(valor: JsonValue | undefined, campo: string): JsonObject {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new ActionError('invalid_params', `"${campo}" deve ser um objeto`);
  }
  return valor;
}

function emLista<U extends string>(valor: string, lista: readonly U[]): valor is U {
  return (lista as readonly string[]).includes(valor);
}

function formato<U extends string>(valor: JsonValue | undefined, campo: string, unidades: readonly U[]): QuantityFormat<U> {
  const entrada = objeto(valor, campo);
  const unit = texto(entrada.unit, `${campo}.unit`);
  if (!emLista(unit, unidades)) throw new ActionError('invalid_params', `"${campo}.unit" inválido: "${unit}"`);
  const decimals = numero(entrada.decimals, `${campo}.decimals`);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 5) {
    throw new ActionError('invalid_params', `"${campo}.decimals" deve ser inteiro de 0 a 5`);
  }
  const saida: QuantityFormat<U> = { unit, decimals };
  if (entrada.suppressZeros !== undefined) {
    if (typeof entrada.suppressZeros !== 'boolean') {
      throw new ActionError('invalid_params', `"${campo}.suppressZeros" deve ser booleano`);
    }
    saida.suppressZeros = entrada.suppressZeros;
  }
  if (entrada.denominator !== undefined) {
    const denominator = numero(entrada.denominator, `${campo}.denominator`);
    if (!(DENOMINATORS as readonly number[]).includes(denominator)) {
      throw new ActionError('invalid_params', `"${campo}.denominator" inválido: ${denominator}`);
    }
    saida.denominator = denominator as (typeof DENOMINATORS)[number];
  }
  return saida;
}

/** Mescla só as grandezas informadas por cima das unidades atuais, preservando as demais. */
function mesclarUnidades(atual: UnitsSettings | undefined, entrada: JsonObject): UnitsSettings {
  if (Object.keys(entrada).length === 0) {
    throw new ActionError('invalid_params', '"units" não pode ser vazio');
  }
  const proximo: UnitsSettings = { ...atual };
  if (entrada.length !== undefined) proximo.length = formato(entrada.length, 'units.length', LENGTH_UNITS);
  if (entrada.smallLength !== undefined) {
    proximo.smallLength = formato(entrada.smallLength, 'units.smallLength', LENGTH_UNITS);
  }
  if (entrada.area !== undefined) proximo.area = formato(entrada.area, 'units.area', AREA_UNITS);
  if (entrada.volume !== undefined) proximo.volume = formato(entrada.volume, 'units.volume', VOLUME_UNITS);
  if (entrada.angle !== undefined) proximo.angle = formato(entrada.angle, 'units.angle', ['deg', 'rad'] as const);
  if (entrada.slope !== undefined) {
    proximo.slope = formato(entrada.slope, 'units.slope', ['percent', 'deg'] as const);
  }
  if (entrada.decimalSymbol !== undefined) {
    const simbolo = texto(entrada.decimalSymbol, 'units.decimalSymbol');
    if (simbolo !== ',' && simbolo !== '.') {
      throw new ActionError('invalid_params', '"units.decimalSymbol" deve ser "," ou "."');
    }
    proximo.decimalSymbol = simbolo;
  }
  if (entrada.currency !== undefined) {
    const moeda = texto(entrada.currency, 'units.currency').trim();
    if (moeda.length < 1 || moeda.length > 4) {
      throw new ActionError('invalid_params', '"units.currency" deve ter de 1 a 4 caracteres');
    }
    proximo.currency = moeda;
  }
  return proximo;
}

function formatoSchema(unidades: readonly string[]): ParamSchema {
  return {
    type: 'object',
    properties: {
      unit: { type: 'string', enum: [...unidades] },
      decimals: { type: 'number', minimum: 0, maximum: 5 },
      suppressZeros: { type: 'boolean' },
      denominator: { type: 'number', enum: [...DENOMINATORS] },
    },
    required: ['unit', 'decimals'],
    additionalProperties: false,
  };
}

const PARAMS_UNIDADES: ParamSchema = {
  type: 'object',
  properties: {
    units: {
      type: 'object',
      description: { pt: 'Grandezas a alterar; as ausentes mantêm o valor atual.', en: 'Quantities to change; missing ones keep their value.' },
      properties: {
        length: formatoSchema(LENGTH_UNITS),
        smallLength: formatoSchema(LENGTH_UNITS),
        area: formatoSchema(AREA_UNITS),
        volume: formatoSchema(VOLUME_UNITS),
        angle: formatoSchema(['deg', 'rad']),
        slope: formatoSchema(['percent', 'deg']),
        decimalSymbol: { type: 'string', enum: [',', '.'] },
        currency: { type: 'string', minLength: 1, maxLength: 4 },
      },
      additionalProperties: false,
    },
  },
  required: ['units'],
  additionalProperties: false,
};

const PARAMS_DEFAULTS: ParamSchema = {
  type: 'object',
  properties: {
    wallTypeId: { type: 'string', minLength: 1 },
    doorTypeId: { type: 'string', minLength: 1 },
    windowTypeId: { type: 'string', minLength: 1 },
    wallHeight: { type: 'number', minimum: 0.1, maximum: 20 },
  },
  additionalProperties: false,
};

/** Ações de projeto registradas no host. */
export const projectActions: readonly ActionDef[] = [
  {
    id: 'nivel.criar',
    group: 'project',
    title: { pt: 'Criar nível', en: 'Create level' },
    description: { pt: 'Cria um nível com o intervalo de vista padrão.', en: 'Creates a level with the default view range.' },
    params: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 40 },
        elevation: { type: 'number', minimum: -100, maximum: 1000 },
      },
      required: ['name', 'elevation'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const name = texto(params.name, 'name').trim();
      if (!name) throw new ActionError('invalid_params', '"name" não pode ser vazio');
      const elevation = numero(params.elevation, 'elevation');
      const id = ctx.newId('lv');
      const level = makeLevel({ id, name, elevation });
      // Como o diálogo (release 0.2.8): inserir um nível no meio não pode trocar o topo automático das escadas e rampas
      // que já existem; fixa-se cada uma no nível que é o topo AGORA, antes de o nível novo entrar.
      const p = ctx.read() as unknown as Project;
      const fixar = Object.values(p.elements)
        .filter((e) => isStair(e) || isRamp(e))
        .filter((e) => e.topLevelId === null)
        .flatMap((e) => {
          const acima = levelAbove(p, e.levelId);
          return acima ? [{ type: 'updateElements', ids: [e.id], patch: { topLevelId: acima.id } }] : [];
        });
      return { commands: [...fixar, { type: 'upsertLevel', level }], result: { id } };
    },
  },
  {
    id: 'nivel.editar',
    group: 'project',
    title: { pt: 'Editar nível', en: 'Edit level' },
    description: { pt: 'Renomeia ou muda a elevação de um nível existente.', en: 'Renames or changes the elevation of a level.' },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        name: { type: 'string', minLength: 1, maxLength: 40 },
        elevation: { type: 'number', minimum: -100, maximum: 1000 },
      },
      required: ['levelId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const levelId = texto(params.levelId, 'levelId');
      if (params.name === undefined && params.elevation === undefined) {
        throw new ActionError('invalid_params', 'informe "name" ou "elevation"');
      }
      const atual = lerProjeto(ctx).levels.find((l) => l.id === levelId);
      if (!atual) throw new ActionError('invalid_params', `nível inexistente: "${levelId}"`, { levelId });
      const name = params.name === undefined ? atual.name : texto(params.name, 'name').trim();
      if (!name) throw new ActionError('invalid_params', '"name" não pode ser vazio');
      const elevation = params.elevation === undefined ? atual.elevation : numero(params.elevation, 'elevation');
      const level: Level = { ...atual, name, elevation };
      return { commands: [{ type: 'upsertLevel', level }], result: { id: levelId } };
    },
  },
  {
    id: 'projeto.renomear',
    group: 'project',
    title: { pt: 'Renomear projeto', en: 'Rename project' },
    params: {
      type: 'object',
      properties: { name: { type: 'string', minLength: 1, maxLength: 200 } },
      required: ['name'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(_ctx, params): ActionResult {
      const name = texto(params.name, 'name').trim();
      if (!name) throw new ActionError('invalid_params', '"name" não pode ser vazio');
      return { commands: [{ type: 'setProjectName', name }], result: { name } };
    },
  },
  {
    id: 'projeto.unidades',
    group: 'project',
    title: { pt: 'Configurar unidades', en: 'Configure units' },
    description: { pt: 'Altera as unidades do projeto preservando as grandezas não informadas.', en: 'Changes project units, preserving the quantities not given.' },
    params: PARAMS_UNIDADES,
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const entrada = objeto(params.units, 'units');
      const units = mesclarUnidades(lerProjeto(ctx).settings.units, entrada);
      return { commands: [{ type: 'setSettings', patch: { units } }], result: { changed: Object.keys(entrada) } };
    },
  },
  {
    id: 'projeto.defaults',
    group: 'project',
    title: { pt: 'Alterar padrões do projeto', en: 'Change project defaults' },
    description: { pt: 'Tipos padrão de parede, porta e janela e o pé-direito.', en: 'Default wall, door and window types and wall height.' },
    params: PARAMS_DEFAULTS,
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const projeto = lerProjeto(ctx);
      const patch: Partial<ProjectDefaults> = {};
      if (params.wallTypeId !== undefined) {
        const id = texto(params.wallTypeId, 'wallTypeId');
        if (!projeto.wallTypes[id]) throw new ActionError('invalid_params', `tipo de parede inexistente: "${id}"`, { wallTypeId: id });
        patch.wallTypeId = id;
      }
      if (params.doorTypeId !== undefined) {
        const id = texto(params.doorTypeId, 'doorTypeId');
        const tipo = projeto.openingTypes[id];
        if (!tipo) throw new ActionError('invalid_params', `tipo de abertura inexistente: "${id}"`, { doorTypeId: id });
        if (tipo.kind !== 'door') throw new ActionError('invalid_params', `"${id}" não é porta`, { doorTypeId: id });
        patch.doorTypeId = id;
      }
      if (params.windowTypeId !== undefined) {
        const id = texto(params.windowTypeId, 'windowTypeId');
        const tipo = projeto.openingTypes[id];
        if (!tipo) throw new ActionError('invalid_params', `tipo de abertura inexistente: "${id}"`, { windowTypeId: id });
        if (tipo.kind !== 'window') throw new ActionError('invalid_params', `"${id}" não é janela`, { windowTypeId: id });
        patch.windowTypeId = id;
      }
      if (params.wallHeight !== undefined) patch.wallHeight = numero(params.wallHeight, 'wallHeight');
      if (Object.keys(patch).length === 0) {
        throw new ActionError('invalid_params', 'informe ao menos um padrão');
      }
      return { commands: [{ type: 'setDefaults', patch }], result: { defaults: patch } };
    },
  },
  {
    id: 'nivel.listar',
    group: 'query',
    title: { pt: 'Listar níveis', en: 'List levels' },
    description: { pt: 'Níveis do projeto com id, nome e elevação.', en: 'Project levels with id, name and elevation.' },
    headless: true,
    mutates: false,
    run(ctx): ActionResult {
      const levels = lerProjeto(ctx).levels.map((l) => ({ id: l.id, name: l.name, elevation: l.elevation }));
      return { result: { levels } };
    },
  },
];
