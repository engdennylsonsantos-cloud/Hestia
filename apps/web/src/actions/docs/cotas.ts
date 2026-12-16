/**
 * Cotas automáticas da planta (docs/ia/PLANO.md §5, frente a2).
 *
 * Reusa o mesmo serviço do diálogo de cotas automáticas: `cotasAutomaticas` de `@hestia/engine`, chamado por
 * `editor.cotasAutomaticasDaPlanta`. A ação só devolve os comandos; quem aplica é o host, num lote atômico.
 *
 * Como o diálogo (release 0.2.8): gerar de novo SUBSTITUI as cotas automáticas (`auto-…`) anteriores dos lados
 * regenerados (`removeDimension` antes dos `addDimension`, no mesmo lote); as distâncias podem vir em mm de papel
 * (`offsetMm`, `espacamentoMm`) na escala da vista (`escala`, padrão 1:100); e a planta pode ser de área ou de disciplina.
 */

import { ActionError, type ActionDef, type ActionResult } from '@hestia/action-api';
import {
  OPENING_DIM_REFS,
  areaPlanOf,
  levelDimensions,
  planAnnotationsOf,
  planViewById,
  sectionAnnotationsOf,
  sectionGraphicsOf,
  WALL_DIM_REFS,
  isOpeningDimRef,
  isWallDimRef,
  type OpeningDimRef,
  type WallDimRef,
} from '@hestia/model';
import {
  cotasAutomaticas,
  cotasAutomaticasSubstituidas,
  cotasSecaoAutomaticasSubstituidas,
  cotasVerticaisSecao,
  type AutoCotaOptions,
  type AutoCotaSecaoOptions,
  type EspessuraCota,
} from '@hestia/engine';
import {
  booleano,
  escolha,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  texto,
} from './common.ts';

const LADOS = ['todos', 'sul', 'norte', 'oeste', 'leste', 'maisProximo'] as const;
const ESPESSURAS: readonly EspessuraCota[] = ['vaoLivre', 'eixo', 'completa'];
const LADOS_SECAO = ['esquerda', 'direita', 'ambos'] as const;

export const cotasActions: readonly ActionDef[] = [
  {
    id: 'cotas.automaticas',
    group: 'docs',
    title: { pt: 'Gerar cotas automáticas', en: 'Generate automatic dimensions' },
    description: {
      pt: 'Cota o nível (ou a planta de área) por camadas: aberturas, paredes, contorno e total, nos lados escolhidos.',
      en: 'Dimensions the level (or area plan) in layers: openings, walls, outline and overall, on the chosen sides.',
    },
    params: {
      type: 'object',
      properties: {
        levelId: { type: 'string', minLength: 1 },
        planId: {
          type: 'string',
          minLength: 1,
          description: {
            pt: 'Planta de área ou de disciplina que recebe as cotas; ausente = planta de piso padrão do nível.',
            en: 'Area or discipline plan that receives the dimensions; absent = the default level floor plan.',
          },
        },
        lados: { type: 'string', enum: [...LADOS] },
        clique: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          required: ['x', 'y'],
          additionalProperties: false,
        },
        offset: { type: 'number', minimum: 0.1, maximum: 100 },
        espacamento: { type: 'number', minimum: 0.1, maximum: 100 },
        geral: { type: 'boolean' },
        geometria: { type: 'boolean' },
        paredes: { type: 'boolean' },
        aberturas: { type: 'boolean' },
        openingRef: { type: 'string', enum: [...OPENING_DIM_REFS] },
        wallRef: { type: 'string', enum: [...WALL_DIM_REFS] },
        somenteExternas: { type: 'boolean' },
        escala: {
          type: 'number',
          minimum: 1,
          maximum: 10000,
          description: { pt: 'Escala da vista (denominador 1:N) que converte mm de papel em metros; padrão 100.', en: 'View scale (1:N denominator) converting paper mm to meters; default 100.' },
        },
        offsetMm: { type: 'number', minimum: 0.1, maximum: 1000, description: { pt: 'Distância da primeira cota ao elemento, em mm de papel (padrão 10).', en: 'Distance from the first dimension to the element, in paper mm (default 10).' } },
        espacamentoMm: { type: 'number', minimum: 0.1, maximum: 1000, description: { pt: 'Espaçamento entre linhas de cota, em mm de papel (padrão 7).', en: 'Spacing between dimension lines, in paper mm (default 7).' } },
        espessura: { type: 'string', enum: [...ESPESSURAS], description: { pt: 'Espessura da parede nas cadeias: vaoLivre (padrão), eixo ou completa.', en: 'Wall thickness in chains: vaoLivre (default), eixo or completa.' } },
        contornos: { type: 'boolean', description: { pt: 'Inclui o contorno de lajes e coberturas do nível (com balanços). Padrão true.', en: 'Include slab and roof outlines of the level (with overhangs). Default true.' } },
        internas: { type: 'boolean', description: { pt: 'Inclui as cadeias internas principais (horizontal e vertical pelo meio). Padrão false.', en: 'Include the main internal chains (horizontal and vertical through the middle). Default false.' } },
      },
      required: ['levelId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const nivel = nivelDe(p, params.levelId);
      const planId = params.planId === undefined ? undefined : texto(params.planId, 'planId').trim();
      if (planId !== undefined) {
        const plano = areaPlanOf(p, planId) ?? planViewById(p, planId);
        if (!plano) throw new ActionError('not_found', `planta inexistente: "${planId}"`, { planId });
        if (plano.levelId !== nivel.id) {
          throw new ActionError(
            'invalid_params',
            `a planta "${planId}" é do nível "${plano.levelId}", não de "${nivel.id}"`,
            { planId, levelId: nivel.id },
          );
        }
      }

      const lados = params.lados === undefined ? undefined : escolha(params.lados, 'lados', LADOS);
      if (lados === 'maisProximo' && params.clique === undefined) {
        throw new ActionError('invalid_params', '"clique" é obrigatório com lados = "maisProximo"');
      }

      const opts: AutoCotaOptions = {};
      if (lados !== undefined) opts.lados = lados;
      if (params.clique !== undefined) opts.clique = ponto(params.clique, 'clique');
      const offset = numeroOpcional(params.offset, 'offset');
      if (offset !== undefined) opts.offset = offset;
      const espacamento = numeroOpcional(params.espacamento, 'espacamento');
      if (espacamento !== undefined) opts.espacamento = espacamento;
      if (params.geral !== undefined) opts.geral = booleano(params.geral, 'geral', true);
      if (params.geometria !== undefined) opts.geometria = booleano(params.geometria, 'geometria', true);
      if (params.paredes !== undefined) opts.paredes = booleano(params.paredes, 'paredes', true);
      if (params.aberturas !== undefined) opts.aberturas = booleano(params.aberturas, 'aberturas', true);
      if (params.openingRef !== undefined) {
        const ref = texto(params.openingRef, 'openingRef');
        if (!isOpeningDimRef(ref)) throw new ActionError('invalid_params', `"openingRef" inválido: "${ref}"`);
        opts.openingRef = ref as OpeningDimRef;
      }
      if (params.wallRef !== undefined) {
        const ref = texto(params.wallRef, 'wallRef');
        if (!isWallDimRef(ref)) throw new ActionError('invalid_params', `"wallRef" inválido: "${ref}"`);
        opts.wallRef = ref as WallDimRef;
      }
      if (params.somenteExternas !== undefined) {
        opts.somenteExternas = booleano(params.somenteExternas, 'somenteExternas', true);
      }

      const escala = numeroOpcional(params.escala, 'escala');
      if (escala !== undefined) opts.escala = escala;
      const offsetMm = numeroOpcional(params.offsetMm, 'offsetMm');
      if (offsetMm !== undefined) opts.offsetMm = offsetMm;
      const espacamentoMm = numeroOpcional(params.espacamentoMm, 'espacamentoMm');
      if (espacamentoMm !== undefined) opts.espacamentoMm = espacamentoMm;
      if (params.espessura !== undefined) opts.espessura = escolha(params.espessura, 'espessura', ESPESSURAS);
      if (params.contornos !== undefined) opts.contornos = booleano(params.contornos, 'contornos', true);
      if (params.internas !== undefined) opts.internas = booleano(params.internas, 'internas', false);

      // Os ids `auto-<nível>-<lado>-…` são o que permite substituir a geração anterior: não se reatribuem.
      const cotas = cotasAutomaticas(p, nivel.id, opts);
      const dona = planId === undefined ? undefined : areaPlanOf(p, planId) ?? planViewById(p, planId);
      const existentes = dona ? planAnnotationsOf(dona).dimensions : levelDimensions(p, nivel.id);
      const antigas = cotasAutomaticasSubstituidas(existentes, nivel.id, cotas, opts);
      const dono = planId === undefined ? {} : { planId };
      const commands = [
        ...antigas.map((id) => ({ type: 'removeDimension', levelId: nivel.id, ...dono, id })),
        ...cotas.map((dimension) => ({ type: 'addDimension', levelId: nivel.id, ...dono, dimension })),
      ];
      return {
        commands,
        result: {
          count: cotas.length,
          ...(antigas.length > 0 ? { substituidas: antigas.length } : {}),
          levelId: nivel.id,
          ...(planId === undefined ? {} : { planId }),
        },
      };
    },
  },
  {
    id: 'cotas.secao',
    group: 'docs',
    title: { pt: 'Gerar cotas verticais do corte', en: 'Generate vertical section dimensions' },
    description: {
      pt: 'Gera as cadeias verticais da vista de corte/elevação: alturas entre níveis e peitoris/vergas dos vãos visíveis.',
      en: 'Generates the vertical chains of a section/elevation view: level heights and sill/head heights of visible openings.',
    },
    params: {
      type: 'object',
      properties: {
        sectionId: { type: 'string', minLength: 1 },
        levelId: { type: 'string', minLength: 1 },
        niveis: { type: 'boolean', description: { pt: 'Alturas entre níveis (padrão true).', en: 'Heights between levels (default true).' } },
        vaos: { type: 'boolean', description: { pt: 'Peitoris e vergas dos vãos visíveis (padrão true).', en: 'Sills and heads of visible openings (default true).' } },
        lado: { type: 'string', enum: [...LADOS_SECAO] },
        escala: { type: 'number', minimum: 1, maximum: 10000 },
        offsetMm: { type: 'number', minimum: 0.1, maximum: 1000 },
        espacamentoMm: { type: 'number', minimum: 0.1, maximum: 1000 },
      },
      required: ['sectionId'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      const sectionId = texto(params.sectionId, 'sectionId').trim();
      const view = p.views.find((v) => v.id === sectionId);
      if (!view) throw new ActionError('not_found', `vista de corte/elevação inexistente: "${sectionId}"`, { sectionId });
      const nivel = params.levelId === undefined ? p.levels[0] : nivelDe(p, params.levelId);
      if (!nivel) throw new ActionError('invalid_params', 'o projeto não tem níveis');
      const opts: AutoCotaSecaoOptions = { escala: sectionGraphicsOf(p).scale };
      if (params.niveis !== undefined) opts.niveis = booleano(params.niveis, 'niveis', true);
      if (params.vaos !== undefined) opts.vaos = booleano(params.vaos, 'vaos', true);
      if (params.lado !== undefined) opts.lado = escolha(params.lado, 'lado', LADOS_SECAO);
      const escala = numeroOpcional(params.escala, 'escala');
      if (escala !== undefined) opts.escala = escala;
      const offsetMm = numeroOpcional(params.offsetMm, 'offsetMm');
      if (offsetMm !== undefined) opts.offsetMm = offsetMm;
      const espacamentoMm = numeroOpcional(params.espacamentoMm, 'espacamentoMm');
      if (espacamentoMm !== undefined) opts.espacamentoMm = espacamentoMm;
      const cotas = cotasVerticaisSecao(p, view, opts);
      const existentes = sectionAnnotationsOf(view).dimensions;
      const antigas = cotasSecaoAutomaticasSubstituidas(existentes, view.id);
      const commands = [
        ...antigas.map((id) => ({ type: 'removeDimension', levelId: nivel.id, sectionId: view.id, id })),
        ...cotas.map((dimension) => ({ type: 'addDimension', levelId: nivel.id, sectionId: view.id, dimension })),
      ];
      return {
        commands,
        result: { count: cotas.length, ...(antigas.length > 0 ? { substituidas: antigas.length } : {}), sectionId: view.id },
      };
    },
  },
];
