/**
 * Ação de massa conceitual (docs/ia/PLANO.md §5, frente a6-site).
 *
 * `massa.criar` recebe as seções (perfil, altura e deslocamentos) e devolve `addMass` com a pilha normalizada. Com UMA
 * seção, a ação fecha o prisma duplicando-a em `z + altura` (padrão 3 m) — o modelo exige duas ou mais seções. Nada é
 * aplicado aqui.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import {
  makeMass,
  massIssue,
  normalizarSecoes,
  type ArranjoMassa,
  type PerfilMassa,
  type SecaoMassa,
} from '@hestia/model';
import {
  PONTO_SCHEMA,
  corDe,
  inteiro,
  lerProjeto,
  nivelDoPedido,
  numero,
  numeroOpcional,
  objeto,
  ponto,
  texto,
  textoOpcional,
  type JsonObject,
} from './common.ts';

const PERFIL_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    forma: { type: 'string', enum: ['circulo', 'elipse', 'poligono', 'livre'] },
    raio: { type: 'number', minimum: 0 },
    rx: { type: 'number', minimum: 0 },
    ry: { type: 'number', minimum: 0 },
    lados: { type: 'number', minimum: 3, maximum: 64 },
    pontos: { type: 'array', items: PONTO_SCHEMA, minItems: 3, maxItems: 256 },
  },
  required: ['forma'],
  additionalProperties: false,
};

const SECAO_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    z: { type: 'number', minimum: -10_000, maximum: 10_000 },
    perfil: PERFIL_SCHEMA,
    rotacao: { type: 'number' },
    escala: { type: 'number', minimum: 0 },
    dx: { type: 'number' },
    dy: { type: 'number' },
  },
  required: ['perfil'],
  additionalProperties: false,
};

const ARRANJO_SCHEMA: ParamSchema = {
  type: 'object',
  properties: {
    n: { type: 'number', minimum: 2, maximum: 64 },
    cx: { type: 'number' },
    cy: { type: 'number' },
    anguloTotal: { type: 'number' },
  },
  required: ['n', 'cx', 'cy', 'anguloTotal'],
  additionalProperties: false,
};

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    levelId: { type: 'string', minLength: 1 },
    nome: { type: 'string', minLength: 1, maxLength: 80 },
    secoes: { type: 'array', items: SECAO_SCHEMA, minItems: 1, maxItems: 64 },
    altura: {
      type: 'number',
      minimum: 0.01,
      maximum: 1000,
      description: { pt: 'Altura do prisma quando só uma seção é informada (padrão 3 m).', en: 'Prism height when only one section is given (default 3 m).' },
    },
    base: { type: 'number', minimum: -10_000, maximum: 10_000, description: { pt: 'Deslocamento vertical da base (m).', en: 'Vertical base offset (m).' } },
    origem: PONTO_SCHEMA,
    interpolacao: { type: 'string', enum: ['linear', 'suave'] },
    resolucao: { type: 'number', minimum: 16, maximum: 128 },
    arranjo: ARRANJO_SCHEMA,
    cor: { type: 'string', minLength: 7, maxLength: 7 },
  },
  required: ['secoes'],
  additionalProperties: false,
};

function perfilDe(valor: JsonValue | undefined, campo: string): PerfilMassa {
  const o = objeto(valor, campo);
  const forma = texto(o.forma, `${campo}.forma`);
  switch (forma) {
    case 'circulo':
      return { forma, raio: numero(o.raio, `${campo}.raio`) };
    case 'elipse':
      return { forma, rx: numero(o.rx, `${campo}.rx`), ry: numero(o.ry, `${campo}.ry`) };
    case 'poligono':
      return { forma, lados: inteiro(o.lados, `${campo}.lados`, 3, 64), raio: numero(o.raio, `${campo}.raio`) };
    case 'livre': {
      if (!Array.isArray(o.pontos) || o.pontos.length < 3) {
        throw new ActionError('invalid_params', `"${campo}.pontos" precisa de pelo menos 3 pontos`);
      }
      return { forma, pontos: o.pontos.map((item, i) => ponto(item, `${campo}.pontos[${i}]`)) };
    }
    default:
      throw new ActionError('invalid_params', `"${campo}.forma" inválido: "${forma}"`);
  }
}

function copiarPerfil(perfil: PerfilMassa): PerfilMassa {
  return perfil.forma === 'livre' ? { forma: 'livre', pontos: perfil.pontos.map((q) => ({ ...q })) } : { ...perfil };
}

function secoesDe(valor: JsonValue | undefined, alturaValor: JsonValue | undefined): SecaoMassa[] {
  if (!Array.isArray(valor)) throw new ActionError('invalid_params', '"secoes" deve ser uma lista');
  const secoes = valor.map((item, i): SecaoMassa => {
    const o = objeto(item, `secoes[${i}]`);
    const z = o.z === undefined ? (i === 0 ? 0 : Number.NaN) : numero(o.z, `secoes[${i}].z`);
    if (!Number.isFinite(z)) {
      throw new ActionError('invalid_params', `"secoes[${i}].z" é obrigatório a partir da segunda seção`);
    }
    return {
      z,
      perfil: perfilDe(o.perfil, `secoes[${i}].perfil`),
      rotacao: numeroOpcional(o.rotacao, `secoes[${i}].rotacao`) ?? 0,
      escala: numeroOpcional(o.escala, `secoes[${i}].escala`) ?? 1,
      dx: numeroOpcional(o.dx, `secoes[${i}].dx`) ?? 0,
      dy: numeroOpcional(o.dy, `secoes[${i}].dy`) ?? 0,
    };
  });
  if (secoes.length === 1) {
    const altura = numeroOpcional(alturaValor, 'altura') ?? 3;
    if (!(altura > 0)) throw new ActionError('invalid_params', '"altura" deve ser maior que zero');
    const unica = secoes[0]!;
    secoes.push({ ...unica, z: unica.z + altura, perfil: copiarPerfil(unica.perfil) });
  }
  return normalizarSecoes(secoes);
}

function arranjoDe(valor: JsonValue | undefined): ArranjoMassa {
  const o: JsonObject = objeto(valor, 'arranjo');
  return {
    n: inteiro(o.n, 'arranjo.n', 2, 64),
    cx: numero(o.cx, 'arranjo.cx'),
    cy: numero(o.cy, 'arranjo.cy'),
    anguloTotal: numero(o.anguloTotal, 'arranjo.anguloTotal'),
  };
}

function criarMassa(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p = lerProjeto(ctx);
  const nivel = nivelDoPedido(p, params.levelId);
  const secoes = secoesDe(params.secoes, params.altura);
  const nome = textoOpcional(params.nome, 'nome')?.trim();
  const interpolacao = params.interpolacao === undefined ? undefined : texto(params.interpolacao, 'interpolacao');
  if (interpolacao !== undefined && interpolacao !== 'linear' && interpolacao !== 'suave') {
    throw new ActionError('invalid_params', `"interpolacao" inválida: "${interpolacao}"`);
  }
  const resolucao = params.resolucao === undefined ? undefined : inteiro(params.resolucao, 'resolucao', 16, 128);
  const base = numeroOpcional(params.base, 'base');
  const origem = params.origem === undefined ? undefined : ponto(params.origem, 'origem');
  const arranjo = params.arranjo === undefined ? undefined : arranjoDe(params.arranjo);

  const massa = makeMass({
    id: ctx.newId('mass'),
    levelId: nivel.id,
    secoes,
    ...(nome ? { name: nome } : {}),
    ...(interpolacao !== undefined ? { interpolacao } : {}),
    ...(resolucao !== undefined ? { resolucao } : {}),
    ...(base !== undefined ? { baseOffset: base } : {}),
    ...(origem !== undefined ? { origem } : {}),
    ...(arranjo !== undefined ? { arranjo } : {}),
    ...(params.cor !== undefined ? { color: corDe(params.cor, 'cor') } : {}),
  });
  const problema = massIssue({ ...massa, order: 0 });
  if (problema) throw new ActionError('invalid_params', problema);
  return { commands: [{ type: 'addMass', mass: massa }], result: { id: massa.id } };
}

/** Ação de criação de massa registrada no host. */
export const massaActions: readonly ActionDef[] = [
  {
    id: 'massa.criar',
    group: 'project',
    title: { pt: 'Criar massa', en: 'Create mass' },
    description: {
      pt: 'Cria a massa conceitual com as seções informadas (uma seção vira um prisma com a altura pedida).',
      en: 'Creates the conceptual mass with the given sections (one section becomes a prism with the requested height).',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: criarMassa,
  },
];
