/**
 * Ação de escada (`escada.criar`): gera escada completa em lance reto, reta com patamar, em L, em U, em leque
 * (winder) ou caracol, dimensionando espelhos e piso pelo desnível entre níveis e pelas regras do tipo.
 */

import { ActionError, type ActionDef, type ActionResult, type ParamSchema } from '@hestia/action-api';
import { resolveStairOne, riserCountFor, treadFor, treadRuleOf } from '@hestia/engine';
import { applyCommand, isStair, makeStair, validateProject } from '@hestia/model';
import {
  PONTO_SCHEMA,
  componentesDe,
  cotaDe,
  direcao,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  texto,
  tipoDe,
  type JsonObject,
} from './common.ts';
import { FORMATOS_ESCADA, gerarPartesEscada, type FormatoEscada } from './escadasFormas.ts';

const LARGURA_PADRAO = 1.2;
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
    formato: {
      type: 'string',
      enum: [...FORMATOS_ESCADA],
      description: {
        pt: 'Geometria da escada: "reta" (padrão), "reta_patamar", "L", "U", "leque" ou "caracol".',
        en: 'Stair geometry: "reta" (default), "reta_patamar", "L", "U", "leque" or "caracol".',
      },
    },
    base: {
      ...PONTO_SCHEMA,
      description: { pt: 'Centro da borda de início (ou centro do caracol).', en: 'Start edge center (or spiral center).' },
    },
    width: { type: 'number', minimum: 0.1, maximum: 20, description: { pt: 'Largura do lance (m).', en: 'Run width (m).' } },
    length: {
      type: 'number',
      minimum: 0.1,
      maximum: 500,
      description: {
        pt: 'Comprimento horizontal (m), só em formato "reta"; ausente = piso pela regra do tipo.',
        en: 'Horizontal length (m), only for "reta"; absent = tread from type rule.',
      },
    },
    rotation: {
      type: 'number',
      description: { pt: 'Direção de subida em radianos (0 = +x) ou ângulo inicial do caracol.', en: 'Rise direction in radians (0 = +x).' },
    },
    turn: {
      type: 'string',
      enum: ['left', 'right'],
      description: { pt: 'Lado do giro em L, U, leque ou caracol (padrão "left").', en: 'Turn side for L, U, leque or caracol (default "left").' },
    },
    landingDepth: { type: 'number', minimum: 0.2, maximum: 20, description: { pt: 'Profundidade do patamar (m).', en: 'Landing depth (m).' } },
    gap: { type: 'number', minimum: 0, maximum: 10, description: { pt: 'Vão interno entre os lances em U (m, padrão 0,10).', en: 'U-stair inner gap (m).' } },
    risersFirst: { type: 'number', minimum: 2, maximum: 200, description: { pt: 'Espelhos no 1º lance.', en: 'Risers in first flight.' } },
    winderRisers: { type: 'number', minimum: 2, maximum: 20, description: { pt: 'Espelhos radiais no leque (padrão 3).', en: 'Radial risers in winder (default 3).' } },
    rInner: { type: 'number', minimum: 0.05, maximum: 20, description: { pt: 'Raio interno do caracol (m).', en: 'Spiral inner radius (m).' } },
    rOuter: { type: 'number', minimum: 0.2, maximum: 30, description: { pt: 'Raio externo do caracol (m).', en: 'Spiral outer radius (m).' } },
    sweep: { type: 'number', description: { pt: 'Varredura angular do caracol em radianos (+ anti-horário).', en: 'Spiral sweep in radians.' } },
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

function formatoDe(params: JsonObject): FormatoEscada {
  if (params.formato === undefined) return 'reta';
  const s = texto(params.formato, 'formato');
  if (!(FORMATOS_ESCADA as readonly string[]).includes(s)) {
    throw new ActionError('invalid_params', `"formato" inválido: "${s}"`, { formatos: [...FORMATOS_ESCADA] });
  }
  return s as FormatoEscada;
}

function turnoDe(params: JsonObject): 'left' | 'right' {
  if (params.turn === undefined) return 'left';
  const s = texto(params.turn, 'turn');
  if (s !== 'left' && s !== 'right') throw new ActionError('invalid_params', `"turn" inválido: "${s}" (use "left" ou "right")`);
  return s;
}

function criarEscada(ctx: Parameters<ActionDef['run']>[0], params: JsonObject): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.stairTypes, params.typeId, 'typeId', 'tipo de escada');
  const tipo = p.stairTypes[typeId]!;
  const cota = cotaDe(p, nivel, params, ALTURA_PADRAO);
  const formato = formatoDe(params);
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
  if (comprimento !== undefined && formato !== 'reta') {
    throw new ActionError('invalid_params', `"length" só se aplica ao formato "reta" (recebido "${formato}")`);
  }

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

  const rotation = numeroOpcional(params.rotation, 'rotation') ?? 0;
  const partes = gerarPartesEscada({
    formato,
    base,
    dir: direcao(rotation),
    rotation,
    width,
    espelhos,
    piso,
    turn: turnoDe(params),
    landingDepth: numeroOpcional(params.landingDepth, 'landingDepth'),
    gap: numeroOpcional(params.gap, 'gap'),
    risersFirst: numeroOpcional(params.risersFirst, 'risersFirst'),
    winderRisers: numeroOpcional(params.winderRisers, 'winderRisers'),
    rInner: numeroOpcional(params.rInner, 'rInner'),
    rOuter: numeroOpcional(params.rOuter, 'rOuter'),
    sweep: numeroOpcional(params.sweep, 'sweep'),
  });

  const stair = makeStair({
    id: ctx.newId('st'),
    typeId,
    levelId: nivel.id,
    topLevelId: cota.topLevelId,
    baseOffset: cota.baseOffset,
    topOffset: cota.topOffset,
    height: cota.height,
    components: componentesDe(partes, (prefixo) => ctx.newId(prefixo)),
  });

  const sim = structuredClone(p);
  const chave = (i: { code: string; elementId?: string }): string => `${i.code}:${i.elementId ?? ''}`;
  const antes = new Set(validateProject(p).filter((i) => i.severity === 'error').map(chave));
  applyCommand(sim, { type: 'addStair', stair });
  const novos = validateProject(sim).filter((i) => i.severity === 'error' && !antes.has(chave(i)));
  if (novos.length > 0) {
    throw new ActionError('invalid_params', `a escada não passou na validação: ${novos.map((i) => i.message).join('; ')}`);
  }
  const stairSim = sim.elements[stair.id];
  const resolvida = isStair(stairSim) ? resolveStairOne(sim, stairSim) : null;
  const errosCroqui = resolvida?.issues.filter((i) => i.severity === 'error') ?? [];
  if (errosCroqui.length > 0) {
    throw new ActionError('invalid_params', `croqui da escada inválido: ${errosCroqui.map((i) => i.message).join('; ')}`);
  }

  return {
    commands: [{ type: 'addStair', stair }],
    result: {
      id: stair.id,
      formato,
      risers: resolvida?.riserCount ?? espelhos,
      riserHeight: resolvida?.riserHeight ?? cota.H / espelhos,
      tread: piso,
      width,
      hasLanding: partes.some((x) => x.kind === 'landing'),
      ...(formato === 'reta' ? { runLength: (espelhos - 1) * piso } : {}),
    },
  };
}

/** Ação de escada registrada no host. */
export const stairActions: readonly ActionDef[] = [
  {
    id: 'escada.criar',
    group: 'model',
    title: { pt: 'Criar escada', en: 'Create stair' },
    description: {
      pt: 'Cria uma escada completa (reta, reta com patamar, em L, em U, em leque ou caracol) dimensionando espelhos e piso para o desnível entre os níveis.',
      en: 'Creates a complete stair (straight, straight with landing, L, U, winder or spiral) sized for the level-to-level height.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarEscada,
  },
];
