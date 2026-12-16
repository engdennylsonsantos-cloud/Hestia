import type { Familia } from '../tipos.ts';
import { FAMILIA_GERADOR_MESA, FAMILIA_GERADOR_MESA_PEDESTAL } from './geradoresMesa.ts';
import { FAMILIA_GERADOR_MESA_ABAS } from './geradoresMesaBorboleta.ts';

/*
 * Famílias de mesa da galeria (0.2.9): a mesa comum e as duas com família própria (pedestal e borboleta de abas), que saíram
 * da comum para caber no limite de corpos de uma família. Todas são do tipo `mesa` no criador.
 */
export const GERADORES_MESA: Familia[] = [FAMILIA_GERADOR_MESA, FAMILIA_GERADOR_MESA_PEDESTAL, FAMILIA_GERADOR_MESA_ABAS];

export { FAMILIA_GERADOR_MESA, FAMILIA_GERADOR_MESA_PEDESTAL, FAMILIA_GERADOR_MESA_ABAS };
