import { wallTopIssue, type Id, type Project } from '@hestia/model';
import type { ToolOptions } from './types.ts';

/** Restrição superior que a paleta realmente aplica ao criar a parede. */
export interface EffectiveWallTop {
  topLevelId: Id | null;
  topOffset: number;
}

/**
 * Opções da paleta podem guardar um nível de topo de outra planta (D1). Se ele não estiver acima da base — mesmo
 * nível, nível abaixo ou inexistente —, vale o padrão sem conexão em vez de criar parede de 1 cm (cenários E e F).
 */
export function effectiveWallTop(
  o: Pick<ToolOptions, 'wallTopLevelId' | 'wallTopOffset' | 'wallHeight'>,
  p: Project,
  levelId: Id,
  baseOffset: number,
): EffectiveWallTop {
  const topLevelId = o.wallTopLevelId ?? null;
  if (!topLevelId) return { topLevelId: null, topOffset: 0 };
  const topOffset = o.wallTopOffset ?? 0;
  const issue = wallTopIssue(p, { levelId, baseOffset, topLevelId, topOffset, height: o.wallHeight });
  return issue ? { topLevelId: null, topOffset: 0 } : { topLevelId, topOffset };
}

/**
 * Estado de colocação de parede que volta ao padrão ao trocar de planta (como o `fillTopOpts` do BimCraft):
 * o topo, o deslocamento do topo e o deslocamento da base digitados numa planta não vazam para a seguinte.
 */
export function resetWallPlacementOptions(o: ToolOptions): ToolOptions {
  return { ...o, wallBaseOffset: 0, wallTopLevelId: null, wallTopOffset: 0 };
}
