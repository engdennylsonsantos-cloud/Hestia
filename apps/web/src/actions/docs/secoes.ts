/**
 * Seções e elevações (docs/ia/PLANO.md §5, frente a2).
 *
 * Cria a `SectionView` a partir de dois pontos e devolve o comando `addView`. A validação é a mesma do comando do
 * modelo (`sectionViewIssue`/`viewNameIssue`); nada aqui aplica a vista nem abre o diálogo de cortes.
 */

import { ActionError, type ActionDef, type ActionResult } from '@hestia/action-api';
import {
  sectionViewIssue,
  viewNameIssue,
  type Project,
  type SectionView,
} from '@hestia/model';
import {
  escolha,
  lerProjeto,
  nivelDe,
  numeroOpcional,
  ponto,
  textoOpcional,
} from './common.ts';

const TIPOS = ['section', 'elevation'] as const;
const PAPEIS = ['north', 'south', 'east', 'west'] as const;
/** Profundidade padrão de uma vista nova (m): cobre o modelo de uma edificação comum. */
const PROFUNDIDADE_PADRAO = 10;

function nomePadrao(p: Project, tipo: 'section' | 'elevation'): string {
  const base = tipo === 'elevation' ? 'Elevação' : 'Corte';
  for (let n = p.views.length + 1; ; n++) {
    const nome = `${base} ${n}`;
    if (!p.views.some((v) => v.name === nome)) return nome;
  }
}

export const secaoActions: readonly ActionDef[] = [
  {
    id: 'secao.criar',
    group: 'docs',
    title: { pt: 'Criar seção ou elevação', en: 'Create section or elevation' },
    description: {
      pt: 'Cria uma vista de corte/elevação entre dois pontos, com profundidade e nível de referência validados.',
      en: 'Creates a section/elevation view between two points, with validated depth and reference level.',
    },
    params: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 80 },
        kind: { type: 'string', enum: [...TIPOS] },
        a: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          required: ['x', 'y'],
          additionalProperties: false,
        },
        b: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          required: ['x', 'y'],
          additionalProperties: false,
        },
        depth: { type: 'number', minimum: 0.1, maximum: 10000 },
        levelId: {
          type: 'string',
          minLength: 1,
          description: {
            pt: 'Nível de referência da vista (validado); a vista em si não guarda o nível.',
            en: 'Reference level for the view (validated); the view itself does not store the level.',
          },
        },
        number: { type: 'string', maxLength: 120 },
        title: { type: 'string', maxLength: 120 },
        label: { type: 'string', maxLength: 120 },
        role: { type: 'string', enum: [...PAPEIS] },
      },
      required: ['a', 'b'],
      additionalProperties: false,
    },
    headless: true,
    mutates: true,
    run(ctx, params): ActionResult {
      const p = lerProjeto(ctx);
      if (params.levelId !== undefined) nivelDe(p, params.levelId);
      const kind = params.kind === undefined ? 'section' : escolha(params.kind, 'kind', TIPOS);
      const name = (textoOpcional(params.name, 'name') ?? nomePadrao(p, kind)).trim();
      const issue = viewNameIssue(p.views, name);
      if (issue) throw new ActionError('invalid_params', issue, { name });
      const depth = numeroOpcional(params.depth, 'depth') ?? PROFUNDIDADE_PADRAO;
      const role = params.role === undefined ? undefined : escolha(params.role, 'role', PAPEIS);
      const id = ctx.newId('v');
      const view: SectionView = {
        id,
        name,
        kind,
        a: ponto(params.a, 'a'),
        b: ponto(params.b, 'b'),
        depth,
        ...(params.number === undefined ? {} : { number: textoOpcional(params.number, 'number') }),
        ...(params.title === undefined ? {} : { title: textoOpcional(params.title, 'title') }),
        ...(params.label === undefined ? {} : { label: textoOpcional(params.label, 'label') }),
        ...(role === undefined ? {} : { role }),
      };
      const invalido = sectionViewIssue(view);
      if (invalido) throw new ActionError('invalid_params', invalido, { id });
      return {
        commands: [{ type: 'addView', view }],
        result: { id, name, kind },
      };
    },
  },
];
