/**
 * Ações de rampa (docs/ia/PLANO.md §5, frente a5): criação reta pelo planejador do motor.
 *
 * `rampa.criar` devolve um único `addRamp` com os componentes de `planRamp` (forma 'straight'). O comprimento manda
 * (`length`) ou a inclinação manda (`slope`); sem nenhum dos dois, vale a inclinação padrão do tipo. L/U e trajeto
 * livre continuam nas ferramentas de rampa.
 */

import { ActionError, type ActionDef, type ActionResult, type ParamSchema } from '@hestia/action-api';
import { planRamp } from '@hestia/engine';
import { makeRamp } from '@hestia/model';
import {
  PONTO_SCHEMA,
  componentesDe,
  cotaDe,
  direcao,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  tipoDe,
  type JsonObject,
} from './common.ts';

/** Altura padrão do topo quando não há nível acima (m), igual ao `makeRamp`. */
const ALTURA_PADRAO = 0.8;

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    typeId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Tipo de rampa; ausente = primeiro tipo do projeto.', en: 'Ramp type; absent = first project type.' },
    },
    base: {
      ...PONTO_SCHEMA,
      description: { pt: 'Centro da borda de início da rampa.', en: 'Center of the ramp start edge.' },
    },
    width: { type: 'number', minimum: 0.1, maximum: 20, description: { pt: 'Largura do lance (m).', en: 'Run width (m).' } },
    length: {
      type: 'number',
      minimum: 0.1,
      maximum: 1000,
      description: { pt: 'Comprimento total do percurso (m); a inclinação sai dele.', en: 'Total path length (m); slope follows from it.' },
    },
    slope: {
      type: 'number',
      minimum: 0.001,
      maximum: 1,
      description: { pt: 'Inclinação alvo (fração); o comprimento sai dela.', en: 'Target slope (fraction); length follows from it.' },
    },
    rotation: {
      type: 'number',
      description: { pt: 'Sentido de subida em radianos (0 = +x).', en: 'Rise direction in radians (0 = +x).' },
    },
    topLevelId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Nível de topo; ausente = o imediatamente acima.', en: 'Top level; absent = the one immediately above.' },
    },
    height: {
      type: 'number',
      minimum: 0.1,
      maximum: 20,
      description: { pt: 'Altura usada só quando não há nível acima (m).', en: 'Height used only when there is no level above (m).' },
    },
    baseOffset: { type: 'number', minimum: -100, maximum: 100 },
    topOffset: { type: 'number', minimum: -100, maximum: 100 },
  },
  required: ['levelId', 'base'],
  additionalProperties: false,
};

function criarRampa(ctx: Parameters<ActionDef['run']>[0], params: JsonObject): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.rampTypes, params.typeId, 'typeId', 'tipo de rampa');
  const tipo = p.rampTypes[typeId]!;
  const cota = cotaDe(p, nivel, params, ALTURA_PADRAO);
  const base = ponto(params.base, 'base');
  const comprimento = numeroOpcional(params.length, 'length');
  const declive = numeroOpcional(params.slope, 'slope');
  if (comprimento !== undefined && declive !== undefined) {
    throw new ActionError('invalid_params', 'informe "length" ou "slope", não os dois');
  }
  const modo = declive !== undefined || comprimento === undefined ? 'slope' : 'length';
  const width = numeroOpcional(params.width, 'width') ?? tipo.defaultWidth;

  const plano = planRamp({
    start: base,
    dir: direcao(numeroOpcional(params.rotation, 'rotation') ?? 0),
    H: cota.H,
    type: tipo,
    shape: 'straight',
    turn: 'left',
    width,
    mode: modo,
    ...(comprimento === undefined ? {} : { length: comprimento }),
    ...(declive === undefined ? {} : { slope: declive }),
  });
  if ('error' in plano) throw new ActionError('invalid_params', plano.error);
  if (!(plano.slope > 0) || plano.slope > 1) {
    throw new ActionError('invalid_params', 'a rampa ficaria com inclinação acima de 100%', {
      slope: plano.slope,
      length: plano.pathLength,
    });
  }

  const ramp = makeRamp({
    id: ctx.newId('rp'),
    typeId,
    levelId: nivel.id,
    topLevelId: cota.topLevelId,
    baseOffset: cota.baseOffset,
    topOffset: cota.topOffset,
    height: cota.height,
    components: componentesDe(plano.parts, (prefixo) => ctx.newId(prefixo)),
    shape: 'straight',
    turn: 'left',
    landingDepth: plano.landingDepth,
    inputMode: modo,
    slopeTarget: modo === 'slope' ? plano.slope : null,
  });
  return {
    commands: [{ type: 'addRamp', ramp }],
    result: { id: ramp.id, flights: plano.flights, slope: plano.slope, length: plano.pathLength, width },
  };
}

/** Ação de rampa registrada no host. */
export const rampActions: readonly ActionDef[] = [
  {
    id: 'rampa.criar',
    group: 'model',
    title: { pt: 'Criar rampa', en: 'Create ramp' },
    description: {
      pt: 'Cria uma rampa reta a partir do centro da borda de início, no nível e no tipo pedidos. O comprimento manda ("length") ou a inclinação manda ("slope"); sem os dois, usa a inclinação padrão do tipo e divide em lances pela norma.',
      en: 'Creates a straight ramp from the center of the start edge, on the requested level and type. Length drives ("length") or slope drives ("slope"); with neither, uses the type default slope and splits flights by the norm.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarRampa,
  },
];
