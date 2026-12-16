/**
 * Ação de lote (docs/ia/PLANO.md §5, frente a6-site).
 *
 * `lote.criar` devolve `addLot` com o contorno anti-horário, um lado por aresta (frente/lateral/fundo com recuo) e os
 * limites urbanísticos informados. Nada é aplicado aqui.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  LOTE_LIMITES,
  ladosPadrao,
  lotFamiliesOf,
  lotIssue,
  makeLot,
  normalizarLote,
  type LadoLote,
  type LimitesLote,
  type PapelLadoLote,
  type ProjectSettings,
} from '@hestia/model';
import {
  CONTORNO_SCHEMA,
  booleano,
  contorno,
  corDe,
  lerProjeto,
  nivelDoPedido,
  numero,
  numeroOpcional,
  objeto,
  texto,
  textoOpcional,
  type JsonObject,
} from './common.ts';

const PAPEIS: readonly PapelLadoLote[] = ['frente', 'lateral', 'fundo'];

const LADO_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    papel: { type: 'string', enum: [...PAPEIS] },
    recuo: { type: 'number', minimum: 0, maximum: LOTE_LIMITES.recuoMax },
  },
  required: ['papel'],
  additionalProperties: false,
};

const LIMITES_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    taxaOcupacaoMax: { type: 'number', minimum: 0, maximum: 1 },
    coefAproveitamentoMax: { type: 'number', minimum: 0, maximum: 100 },
    permeabilidadeMin: { type: 'number', minimum: 0, maximum: 1 },
    gabaritoMax: { type: 'number', minimum: 0 },
  },
  additionalProperties: false,
};

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    nome: { type: 'string', minLength: 1, maxLength: 80 },
    contorno: CONTORNO_SCHEMA,
    lados: {
      type: 'array',
      description: { pt: 'Um lado por aresta, na ordem do contorno; ausente = todos laterais com recuo 0.', en: 'One side per edge, in boundary order; absent = all lateral with zero setback.' },
      items: LADO_SCHEMA,
      minItems: 3,
      maxItems: LOTE_LIMITES.pontos,
    },
    limites: LIMITES_SCHEMA,
    mostrarEdificavel: { type: 'boolean' },
    cor: { type: 'string', minLength: 7, maxLength: 7 },
    familyId: { type: 'string', minLength: 1 },
  },
  required: ['contorno'],
  additionalProperties: false,
};

function ladosDe(valor: JsonValue | undefined, quantidade: number): LadoLote[] {
  if (valor === undefined) return ladosPadrao(quantidade);
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', '"lados" deve ser uma lista');
  if (valor.length !== quantidade) {
    throw new ActionError('invalid_params', `"lados" precisa de um lado por aresta (${quantidade})`, {
      lados: valor.length,
      arestas: quantidade,
    });
  }
  return valor.map((item, i) => {
    const o = objeto(item, `lados[${i}]`);
    const papel = texto(o.papel, `lados[${i}].papel`);
    if (!PAPEIS.includes(papel as PapelLadoLote)) {
      throw new ActionError('invalid_params', `"lados[${i}].papel" inválido: "${papel}"`);
    }
    return { papel: papel as PapelLadoLote, recuo: numeroOpcional(o.recuo, `lados[${i}].recuo`) ?? 0 };
  });
}

function limitesDe(valor: JsonValue | undefined): LimitesLote {
  if (valor === undefined) return {};
  const o: JsonObject = objeto(valor, 'limites');
  const limites: LimitesLote = {};
  if (o.taxaOcupacaoMax !== undefined) limites.taxaOcupacaoMax = numero(o.taxaOcupacaoMax, 'limites.taxaOcupacaoMax');
  if (o.coefAproveitamentoMax !== undefined) {
    limites.coefAproveitamentoMax = numero(o.coefAproveitamentoMax, 'limites.coefAproveitamentoMax');
  }
  if (o.permeabilidadeMin !== undefined) limites.permeabilidadeMin = numero(o.permeabilidadeMin, 'limites.permeabilidadeMin');
  if (o.gabaritoMax !== undefined) limites.gabaritoMax = numero(o.gabaritoMax, 'limites.gabaritoMax');
  return limites;
}

function familyIdDe(p: { readonly settings: ProjectSettings }, valor: JsonValue | undefined): string | undefined {
  if (valor === undefined) return undefined;
  const id = texto(valor, 'familyId');
  if (!lotFamiliesOf(p.settings).some((familia) => familia.id === id)) {
    throw new ActionError('not_found', `família de lote inexistente: "${id}"`, { familyId: id });
  }
  return id;
}

function criarLote(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDoPedido(p, params.levelId);
  const cru = contorno(params.contorno);
  if (cru.length > LOTE_LIMITES.pontos) {
    throw new ActionError('invalid_params', `"contorno" tem mais de ${LOTE_LIMITES.pontos} pontos`, { pontos: cru.length });
  }
  const lados = ladosDe(params.lados, cru.length);
  const { contorno: anel, lados: ladosNormalizados } = normalizarLote(cru, lados);
  const nome = textoOpcional(params.nome, 'nome')?.trim();
  const familyId = familyIdDe(p, params.familyId);

  const lote = makeLot({
    id: ctx.newId('lt'),
    levelId: nivel.id,
    contorno: anel,
    lados: ladosNormalizados,
    limites: limitesDe(params.limites),
    ...(nome ? { name: nome } : {}),
    ...(params.mostrarEdificavel !== undefined
      ? { mostrarEdificavel: booleano(params.mostrarEdificavel, 'mostrarEdificavel', true) }
      : {}),
    ...(params.cor !== undefined ? { color: corDe(params.cor, 'cor') } : {}),
    ...(familyId !== undefined ? { familyId } : {}),
  });
  const problema = lotIssue({ ...lote, order: 0 });
  if (problema) throw new ActionError('invalid_params', problema);
  return { commands: [{ type: 'addLot', lot: lote }], result: { id: lote.id } };
}

/** Ação de criação de lote registrada no host. */
export const loteActions: readonly ActionDef[] = [
  {
    id: 'lote.criar',
    group: 'project',
    title: { pt: 'Criar lote', en: 'Create lot' },
    description: {
      pt: 'Cria o lote com o contorno, os lados (papel e recuo) e os limites urbanísticos informados.',
      en: 'Creates the lot with the given boundary, sides (role and setback) and zoning limits.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarLote,
  },
];
