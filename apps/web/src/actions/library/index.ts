/**
 * Ações da biblioteca do projeto (docs/ia/PLANO.md §5, frente a6-site): materiais.
 *
 * Todas são headless: devolvem `commands` do modelo (ou o resultado de consulta) e quem aplica é o host.
 * PEDIDO ao i1: incluir `libraryActions` em `apps/web/src/actions/registry.ts`.
 */

import type { ActionDef } from '@hestia/action-api';
import { libraryActions as materialActions } from './material.ts';

/** Ações da biblioteca registradas no host. */
export const libraryActions: readonly ActionDef[] = [...materialActions];
