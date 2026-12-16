/**
 * Quantitativos como consulta (docs/ia/PLANO.md §5, frente a2, prioridade 5).
 *
 * Reusa as mesmas tabelas que os diálogos de quantitativo mostram (`buildWallSchedule`, `buildSlabSchedule`,
 * `buildRoomSchedule`, `buildOpeningSchedule` de `@hestia/engine`). São `group: 'query'`, `mutates: false`: o agente lê
 * linhas e totais para orçar, sem criar quadro nem alterar o projeto.
 */

import { type ActionDef, type ActionResult, type JsonValue } from '@hestia/action-api';
import type { Project } from '@hestia/model';
import {
  buildOpeningSchedule,
  buildRoomSchedule,
  buildSlabSchedule,
  buildWallSchedule,
} from '@hestia/engine';
import { lerProjeto } from './common.ts';

type Tabela = { readonly rows: readonly unknown[]; readonly totals: unknown };

function consultaDe(
  id: string,
  title: ActionDef['title'],
  description: ActionDef['description'],
  tabela: (p: Project) => Tabela,
): ActionDef {
  return {
    id,
    group: 'query',
    title,
    ...(description === undefined ? {} : { description }),
    headless: true,
    mutates: false,
    run(ctx): ActionResult {
      return { result: tabela(lerProjeto(ctx)) as unknown as JsonValue };
    },
  };
}

export const tabelaActions: readonly ActionDef[] = [
  consultaDe(
    'consulta.tabela.paredes',
    { pt: 'Quantitativo de paredes', en: 'Wall schedule' },
    {
      pt: 'Paredes com comprimento, faces, vãos e volume líquido, mais totais e volume por material.',
      en: 'Walls with length, faces, openings and net volume, plus totals and volume by material.',
    },
    (p) => buildWallSchedule(p),
  ),
  consultaDe(
    'consulta.tabela.lajes',
    { pt: 'Quantitativo de lajes', en: 'Slab schedule' },
    {
      pt: 'Lajes com área em planta, área de face, perímetro, espessura e volume.',
      en: 'Slabs with plan area, face area, perimeter, thickness and volume.',
    },
    (p) => buildSlabSchedule(p),
  ),
  consultaDe(
    'consulta.tabela.ambientes',
    { pt: 'Quantitativo de ambientes', en: 'Room schedule' },
    {
      pt: 'Ambientes com área, perímetro e volume, mais totais gerais e por nível.',
      en: 'Rooms with area, perimeter and volume, plus overall and per-level totals.',
    },
    (p) => buildRoomSchedule(p),
  ),
  consultaDe(
    'consulta.tabela.aberturas',
    { pt: 'Quantitativo de aberturas', en: 'Opening schedule' },
    {
      pt: 'Portas e janelas por tipo e medida efetiva, com quantidade, áreas e totais.',
      en: 'Doors and windows by type and effective size, with count, areas and totals.',
    },
    (p) => buildOpeningSchedule(p),
  ),
];
