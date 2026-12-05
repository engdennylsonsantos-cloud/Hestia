/**
 * Ações de escada (docs/ia/PLANO.md §5, frente a5): criação por lance reto.
 *
 * `escada.criar` devolve um único `addStair` com o croqui do lance já gerado (`generateStraightRun`): subconjunto
 * documentado — lance reto, sem patamar nem curva. O caracol, o L/U e a escada livre ficam para as ferramentas de
 * croqui (o comando aceita qualquer croqui; esta ação não inventa um).
 */

import { ActionError, type ActionDef, type ActionResult, type ParamSchema } from '@hestia/action-api';
import { generateStraightRun, riserCountFor, treadFor, treadRuleOf } from '@hestia/engine';
import { makeStair } from '@hestia/model';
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

/** Largura padrão do lance (m), a mesma da ferramenta quando a opção não foi escolhida. */
const LARGURA_PADRAO = 1.2;
/** Altura padrão do topo quando não há nível acima (m), igual ao `makeStair`. */
const ALTURA_PADRAO = 2.8;

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    typeId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Tipo de escada; ausente = primeiro tipo do projeto.', en: 'Stair type; absent = first project type.' },
    },
    base: {
      ...PONTO_SCHEMA,
      description: { pt: 'Centro da borda de início (1º espelho).', en: 'Center of the start edge (first riser).' },
    },
    width: { type: 'number', minimum: 0.1, maximum: 20, description: { pt: 'Largura do lance (m).', en: 'Run width (m).' } },
    length: {
      type: 'number',
      minimum: 0.1,
      maximum: 500,
      description: {
        pt: 'Comprimento horizontal do lance (m); ausente = piso calculado pelo tipo.',
        en: 'Horizontal run length (m); absent = tread calculated from the type.',
      },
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

function criarEscada(ctx: Parameters<ActionDef['run']>[0], params: JsonObject): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.stairTypes, params.typeId, 'typeId', 'tipo de escada');
  const tipo = p.stairTypes[typeId]!;
  const cota = cotaDe(p, nivel, params, ALTURA_PADRAO);
  const base = ponto(params.base, 'base');
  const width = numeroOpcional(params.width, 'width') ?? LARGURA_PADRAO;
  if (!(width > 0)) throw new ActionError('invalid_params', '"width" deve ser positiva', { width });

  const espelhos = riserCountFor(cota.H, tipo.maxRiser);
  if (espelhos < 2) {
    throw new ActionError('invalid_params', 'o desnível não comporta um lance de 2 espelhos', {
      height: cota.H,
      maxRiser: tipo.maxRiser,
    });
  }

  const regra = treadRuleOf(tipo);
  const comprimento = numeroOpcional(params.length, 'length');
  let piso: number;
  if (comprimento === undefined) {
    piso = treadFor(cota.H / espelhos, regra);
  } else {
    piso = comprimento / (espelhos - 1);
    if (!(piso >= tipo.minTread - 1e-9) || !(piso <= regra.maxTread + 1e-9)) {
      throw new ActionError('invalid_params', 'o comprimento pedido deixa o piso fora da faixa do tipo', {
        tread: piso,
        minTread: tipo.minTread,
        maxTread: regra.maxTread,
      });
    }
  }

  const esboco = generateStraightRun({
    start: base,
    dir: direcao(numeroOpcional(params.rotation, 'rotation') ?? 0),
    width,
    risers: espelhos,
    tread: piso,
  });
  const stair = makeStair({
    id: ctx.newId('st'),
    typeId,
    levelId: nivel.id,
    topLevelId: cota.topLevelId,
    baseOffset: cota.baseOffset,
    topOffset: cota.topOffset,
    height: cota.height,
    components: componentesDe([{ kind: 'run', run: { ...esboco, generatedBy: 'straight' } }], (prefixo) => ctx.newId(prefixo)),
  });
  return {
    commands: [{ type: 'addStair', stair }],
    result: { id: stair.id, risers: espelhos, tread: piso, runLength: (espelhos - 1) * piso, width },
  };
}

/** Ação de escada registrada no host. */
export const stairActions: readonly ActionDef[] = [
  {
    id: 'escada.criar',
    group: 'model',
    title: { pt: 'Criar escada', en: 'Create stair' },
    description: {
      pt: 'Cria uma escada de lance reto a partir do centro da borda de início, no nível e no tipo pedidos. O número de espelhos vem da altura entre níveis e do espelho máximo do tipo; o piso, da regra do tipo (ou do comprimento pedido).',
      en: 'Creates a straight-run stair from the center of the start edge, on the requested level and type. Riser count comes from the level height and the type max riser; tread from the type rule (or the requested length).',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarEscada,
  },
];
