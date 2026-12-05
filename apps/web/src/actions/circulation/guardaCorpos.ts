/**
 * Ações de guarda-corpo (docs/ia/PLANO.md §5, frente a5): caminho manual.
 *
 * `guardacorpo.criar` devolve um único `addGuardaCorpo` com o hospedeiro manual (borda de laje, varanda, mezanino ou
 * livre). Hospedar em escada/rampa existente continua na ferramenta (o comando aceita, mas a ação exigiria escolher
 * lados e posição de base); o tipo é sempre um dos existentes no projeto — a ação não cria tipo.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  LIMITES_GUARDA_CORPO,
  makeGuardaCorpo,
  type HospedeiroManual,
  type PontoCaminhoGC,
} from '@hestia/model';
import {
  PONTO_SCHEMA,
  booleano,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  tipoDe,
  type JsonObject,
  type Ponto,
} from './common.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    typeId: {
      type: 'string',
      minLength: 1,
      description: { pt: 'Tipo de guarda-corpo; ausente = primeiro tipo do projeto.', en: 'Railing type; absent = first project type.' },
    },
    path: {
      type: 'array',
      minItems: 2,
      maxItems: LIMITES_GUARDA_CORPO.caminhoManual,
      items: PONTO_SCHEMA,
      description: {
        pt: 'Vértices do caminho em planta (m), na ordem do percurso; mínimo 2.',
        en: 'Path vertices in plan (m), in travel order; at least 2.',
      },
    },
    height: {
      type: 'number',
      minimum: 0.1,
      maximum: 20,
      description: { pt: 'Altura de instância (m); ausente = a do tipo.', en: 'Instance height (m); absent = the type height.' },
    },
    fechado: {
      type: 'boolean',
      description: { pt: 'Fecha o laço (o último ponto liga ao primeiro); exige 3 pontos.', en: 'Closes the loop (last point joins the first); needs 3 points.' },
    },
  },
  required: ['levelId', 'path'],
  additionalProperties: false,
};

function mesmoPonto(a: Ponto, b: Ponto): boolean {
  return Math.abs(a.x - b.x) <= 1e-9 && Math.abs(a.y - b.y) <= 1e-9;
}

function caminhoDe(valor: JsonValue | undefined, fechado: boolean): PontoCaminhoGC[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', '"path" deve ser uma lista de pontos');
  if (valor.length < 2) throw new ActionError('invalid_params', '"path" precisa de pelo menos 2 pontos', { pontos: valor.length });
  if (valor.length > LIMITES_GUARDA_CORPO.caminhoManual) {
    throw new ActionError('invalid_params', '"path" passa do limite de pontos', {
      pontos: valor.length,
      max: LIMITES_GUARDA_CORPO.caminhoManual,
    });
  }
  const pontos = valor.map((item, i) => ponto(item, `path[${i}]`));
  for (let i = 0; i < pontos.length; i++) {
    const anterior = pontos[i - 1];
    if (anterior && mesmoPonto(anterior, pontos[i]!)) {
      throw new ActionError('invalid_params', `"path[${i}]" repete o ponto anterior`, { indice: i });
    }
  }
  if (fechado) {
    if (pontos.length < 3) {
      throw new ActionError('invalid_params', '"path" fechado precisa de pelo menos 3 pontos', { pontos: pontos.length });
    }
    if (mesmoPonto(pontos[0]!, pontos[pontos.length - 1]!)) {
      throw new ActionError('invalid_params', '"path" fechado não deve repetir o primeiro ponto no fim');
    }
  }
  return pontos.map((p) => ({ x: p.x, y: p.y, dz: 0 }));
}

function criarGuardaCorpo(ctx: Parameters<ActionDef['run']>[0], params: JsonObject): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDe(p, params.levelId);
  const typeId = tipoDe(p.tiposGuardaCorpo ?? {}, params.typeId, 'typeId', 'tipo de guarda-corpo');
  const fechado = booleano(params.fechado, 'fechado', false);
  const caminho = caminhoDe(params.path, fechado);
  const altura = numeroOpcional(params.height, 'height');
  if (altura !== undefined && !(altura > 0)) {
    throw new ActionError('invalid_params', '"height" deve ser positiva', { height: altura });
  }
  const hospedeiro: HospedeiroManual = { tipo: 'manual', uso: 'livre', caminho, fechado, ladoDeslocamento: 'esquerdo' };
  const guardaCorpo = makeGuardaCorpo({
    id: ctx.newId('gc'),
    levelId: nivel.id,
    typeId,
    hospedeiro,
    altura: altura ?? null,
  });
  return {
    commands: [{ type: 'addGuardaCorpo', guardaCorpo }],
    result: { id: guardaCorpo.id, points: caminho.length, closed: fechado },
  };
}

/** Ação de guarda-corpo registrada no host. */
export const railingActions: readonly ActionDef[] = [
  {
    id: 'guardacorpo.criar',
    group: 'model',
    title: { pt: 'Criar guarda-corpo', en: 'Create railing' },
    description: {
      pt: 'Cria um guarda-corpo de caminho manual (borda de laje, varanda, mezanino ou livre) no nível, tipo e altura pedidos. O caminho tem no mínimo 2 pontos e pode fechar o laço.',
      en: 'Creates a manual-path railing (slab edge, balcony, mezzanine or free) on the requested level, type and height. The path has at least 2 points and may close the loop.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarGuardaCorpo,
  },
];
