import { OPENING_SILL_BOARD_DEFAULT } from './openingExtras.ts';
import { OPENING_THRESHOLD_DEFAULT } from './openingHardware.ts';
import type { OpeningType } from './types.ts';
import type { OpeningComposition } from './openingComposition.ts';

function pedrasPadraoDoCatalogo(o: Omit<OpeningType, 'frameMaterialId' | 'glassMaterialId' | 'closure'>): Partial<Pick<OpeningType, 'sillBoard' | 'threshold'>> {
  if (o.leaves === 0 || o.shape || o.id.startsWith('ot_cortina_')) return {};
  if (o.kind === 'window' && o.sill > 0 && o.sillBoard === undefined) {
    return { sillBoard: { ...OPENING_SILL_BOARD_DEFAULT } };
  }
  if (o.kind === 'door' && o.plan !== 'garage' && o.threshold === undefined) {
    return { threshold: { ...OPENING_THRESHOLD_DEFAULT } };
  }
  return {};
}

/**
 * Monta um tipo de abertura do catálogo com o vidro padrão e o fechamento herdado do tipo de parede. `frame` é o material
 * do batente (madeira nas portas, alumínio nas janelas). Usado por defaults.ts e pelos catálogos brasileiros.
 */
export const ot = (o: Omit<OpeningType, 'frameMaterialId' | 'glassMaterialId' | 'closure'>, frame = 'mat_madeira'): OpeningType => ({
  ...pedrasPadraoDoCatalogo(o),
  ...o,
  frameMaterialId: frame,
  glassMaterialId: 'mat_vidro',
  closure: 'inherit',
});

/** Tipo de composição (células e perfis, spec F1): `ot` com a composição gravada no próprio tipo. */
export const otComposicao = (
  o: Omit<OpeningType, 'frameMaterialId' | 'glassMaterialId' | 'closure' | 'composition'>,
  composition: OpeningComposition,
  frame = 'mat_madeira',
): OpeningType => ({ ...ot(o, frame), composition });
