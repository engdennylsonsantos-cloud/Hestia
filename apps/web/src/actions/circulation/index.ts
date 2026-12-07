/**
 * Ações de circulação (docs/ia/PLANO.md §5, frente a5): escada, rampa e guarda-corpo.
 *
 * Todas são headless: devolvem `commands` do modelo e quem aplica é o host, pelo caminho único de escrita
 * (ensaio → prévia → apply atômico). Nenhuma abre diálogo nem escreve no projeto.
 *
 * PEDIDO ao i1: em `apps/web/src/actions/registry.ts`, importar `circulationActions` de
 * `./circulation/index.ts` e incluí-lo na criação do registro, ao lado de `modelActions`, `docsActions` e
 * `contentActions`.
 *
 * Observação de contrato: o id é `guardacorpo.criar` (minúsculo) porque a gramática do registro só aceita
 * `[a-z][a-z0-9]*` em cada segmento; `guardaCorpo.criar` seria recusado com `bad_id`.
 */

import type { ActionDef } from '@hestia/action-api';
import { stairActions } from './escadas.ts';
import { railingActions } from './guardaCorpos.ts';
import { rampActions } from './rampas.ts';

export { stairActions } from './escadas.ts';
export { railingActions } from './guardaCorpos.ts';
export { rampActions } from './rampas.ts';

/** Conjunto registrado pelo host para a circulação vertical e horizontal. */
export const circulationActions: readonly ActionDef[] = [...stairActions, ...rampActions, ...railingActions];
