/**
 * Ações de modelagem central (docs/ia/PLANO.md §5, frente a4).
 *
 * Reúne paredes, aberturas, piso/laje/forro, cobertura, ambiente e remoção. Todas são headless: devolvem `commands` do
 * modelo e quem aplica é o host, pelo caminho único de escrita (ensaio → prévia → apply atômico). PEDIDO ao i1: incluir
 * `modelActions` em `apps/web/src/actions/registry.ts`.
 */

import type { ActionDef } from '@hestia/action-api';
import { openingActions } from './aberturas.ts';
import { completeRoomActions } from './ambienteCompleto.ts';
import { roomActions } from './ambientes.ts';
import { houseActions } from './casaPrograma.ts';
import { roofActions } from './cobertura.ts';
import { elementActions } from './elementos.ts';
import { wallActions } from './paredes.ts';
import { positionedDoorActions } from './portaRegra.ts';
import { sobradoActions } from './sobradoPrograma.ts';
import { surfaceActions } from './superficies.ts';
import { roomSurfaceActions } from './superficiesAmbiente.ts';

/** Ações de modelagem central registradas no host. */
export const modelActions: readonly ActionDef[] = [
  ...wallActions,
  ...openingActions,
  ...positionedDoorActions,
  ...surfaceActions,
  ...roomSurfaceActions,
  ...roofActions,
  ...roomActions,
  ...completeRoomActions,
  ...houseActions,
  ...sobradoActions,
  ...elementActions,
];
