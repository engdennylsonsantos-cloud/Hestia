/**
 * Ação de cobertura (docs/ia/PLANO.md §5, frente a4): telhado por contorno no nível pedido.
 *
 * O tipo define as camadas; a forma e a inclinação vêm dos padrões do modelo (`makeRoof`: duas águas, 30 %) ou de
 * `params`. Antes de devolver o comando, o lote é ensaiado numa CÓPIA e `validateProject` precisa continuar sem erros
 * novos — a ação nunca aplica nada no projeto vivo.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  DEFAULT_EAVE,
  applyCommand,
  makeRoof,
  validateProject,
  type Command,
  type Project,
  type RafterCut,
  type RoofEave,
  type RoofShape,
} from '@hestia/model';
import {
  CONTORNO_SCHEMA,
  MODO_CONTORNO_SCHEMA,
  PONTO_SCHEMA,
  booleano,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  objeto,
  ponto,
  resolverContorno,
  texto,
  tipoDe,
  type JsonObject,
} from './common.ts';

const SHAPES: readonly RoofShape[] = ['shed', 'gable', 'hip'];
const RAFTER_CUTS: readonly RafterCut[] = ['plumb', 'square'];

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    contorno: CONTORNO_SCHEMA,
    modo: MODO_CONTORNO_SCHEMA,
    typeId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Tipo de telhado; ausente = primeiro tipo do projeto.', en: 'Roof type; absent = first project type.' },
    },
    beiral: {
      type: 'number',
      minimum: 0,
      maximum: 10,
      description: { pt: 'Balanço do beiral em todas as arestas (m); ausente = 0.', en: 'Eave overhang on every edge (m); absent = 0.' },
    },
    params: {
      type: 'object',
      description: {
        pt: 'Ajustes opcionais da forma; ausentes mantêm os padrões do modelo.',
        en: 'Optional shape overrides; absent ones keep the model defaults.',
      },
      properties: {
        shape: { type: 'string', enum: [...SHAPES] },
        slopePercent: { type: 'number', minimum: 0.1, maximum: 300 },
        heightOffset: { type: 'number', minimum: -100, maximum: 100 },
        dir: PONTO_SCHEMA,
        rafterCut: { type: 'string', enum: [...RAFTER_CUTS] },
        joinOthers: { type: 'boolean' },
        eave: {
          type: 'object',
          properties: {
            fascia: { type: 'boolean' },
            fasciaHeight: { type: 'number', minimum: 0, maximum: 5 },
            gutter: { type: 'boolean' },
            soffit: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
  },
  required: ['levelId'],
  additionalProperties: false,
};

function eaveDe(valor: JsonValue | undefined): RoofEave {
  if (valor === undefined) return { ...DEFAULT_EAVE };
  const entrada = objeto(valor, 'params.eave');
  return {
    fascia: booleano(entrada.fascia, 'params.eave.fascia', DEFAULT_EAVE.fascia),
    fasciaHeight: numeroOpcional(entrada.fasciaHeight, 'params.eave.fasciaHeight') ?? DEFAULT_EAVE.fasciaHeight,
    gutter: booleano(entrada.gutter, 'params.eave.gutter', DEFAULT_EAVE.gutter),
    soffit: booleano(entrada.soffit, 'params.eave.soffit', DEFAULT_EAVE.soffit),
  };
}

function formaDe(entrada: JsonObject): RoofShape | undefined {
  if (entrada.shape === undefined) return undefined;
  const forma = texto(entrada.shape, 'params.shape');
  if (!(SHAPES as readonly string[]).includes(forma)) {
    throw new ActionError('invalid_params', `"params.shape" inválido: "${forma}"`, { shapes: [...SHAPES] });
  }
  return forma as RoofShape;
}

function rafterCutDe(entrada: JsonObject): RafterCut | undefined {
  if (entrada.rafterCut === undefined) return undefined;
  const corte = texto(entrada.rafterCut, 'params.rafterCut');
  if (!(RAFTER_CUTS as readonly string[]).includes(corte)) {
    throw new ActionError('invalid_params', `"params.rafterCut" inválido: "${corte}"`);
  }
  return corte as RafterCut;
}

const chaveDoErro = (i: { code: string; elementId?: string }): string => `${i.code}:${i.elementId ?? ''}`;

/** Aplica o comando numa cópia e recusa quando `validateProject` ganha erro que não existia antes. */
function ensaiar(p: Project, command: Command): void {
  const antes = new Set(validateProject(p).filter((i) => i.severity === 'error').map(chaveDoErro));
  const copia = structuredClone(p);
  applyCommand(copia, command);
  const novos = validateProject(copia).filter((i) => i.severity === 'error' && !antes.has(chaveDoErro(i)));
  if (novos.length > 0) {
    throw new ActionError(
      'invalid_params',
      `o telhado não passa na verificação: ${novos.map((i) => i.message).join('; ')}`,
      { issues: novos.map((i) => ({ code: i.code, message: i.message })) },
    );
  }
}

function criarCobertura(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.roofTypes, params.typeId, 'typeId', 'tipo de telhado');
  const boundary = resolverContorno(p, nivel, params).boundary;
  const beiral = numeroOpcional(params.beiral, 'beiral') ?? 0;
  const extras = params.params === undefined ? {} : objeto(params.params, 'params');
  const shape = formaDe(extras);
  const rafterCut = rafterCutDe(extras);
  const dir = extras.dir === undefined ? undefined : ponto(extras.dir, 'params.dir');
  const roof = makeRoof({
    id: ctx.newId('rf'),
    typeId,
    levelId: nivel.id,
    boundary,
    edgeOverhangs: boundary.map(() => beiral),
    eave: eaveDe(extras.eave),
    ...(shape ? { shape } : {}),
    ...(rafterCut ? { rafterCut } : {}),
    ...(dir ? { dir } : {}),
    ...(extras.slopePercent !== undefined ? { slopePercent: numeroOpcional(extras.slopePercent, 'params.slopePercent') } : {}),
    ...(extras.heightOffset !== undefined ? { heightOffset: numeroOpcional(extras.heightOffset, 'params.heightOffset') } : {}),
    ...(extras.joinOthers !== undefined ? { joinOthers: booleano(extras.joinOthers, 'params.joinOthers', true) } : {}),
  });
  const command: Command = { type: 'addRoof', roof };
  ensaiar(p, command);
  return { commands: [command], result: { id: roof.id } };
}

/** Ações de cobertura registradas no host. */
export const roofActions: readonly ActionDef[] = [
  {
    id: 'cobertura.criar',
    group: 'model',
    title: { pt: 'Criar cobertura', en: 'Create roof' },
    description: {
      pt: 'Cria um telhado por contorno com as camadas do tipo e o balanço do beiral; valida o ensaio antes de responder.',
      en: 'Creates a footprint roof with the type layers and eave overhang; validates the rehearsal before answering.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarCobertura,
  },
];
