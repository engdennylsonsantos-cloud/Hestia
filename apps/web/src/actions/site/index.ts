/**
 * Ações de implantação (docs/ia/PLANO.md §5, frente a6-site): terreno, região de terreno, lote, localização e massa.
 *
 * Todas são headless: devolvem `commands` do modelo e quem aplica é o host, pelo caminho único de escrita (ensaio →
 * prévia → apply atômico). PEDIDO ao i1: incluir `siteActions` em `apps/web/src/actions/registry.ts`.
 */

import type { ActionDef } from '@hestia/action-api';
import { localizacaoActions } from './localizacao.ts';
import { loteActions } from './lote.ts';
import { massaActions } from './massa.ts';
import { terrenoActions } from './terreno.ts';

/** Ações de implantação registradas no host. */
export const siteActions: readonly ActionDef[] = [
  ...terrenoActions,
  ...loteActions,
  ...localizacaoActions,
  ...massaActions,
];
