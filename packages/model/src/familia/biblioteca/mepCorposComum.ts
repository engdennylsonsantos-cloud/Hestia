import type { Corpo, FormaCorpo, Ponto3 } from '../tiposCorpo.ts';

/*
 * Helpers compartilhados dos builders paramétricos de louças e metais sanitários (ficha F7).
 * Os builders usam apenas os parâmetros já declarados em cada família.
 */

export const MEDIO_FINO: ('medio' | 'fino')[] = ['medio', 'fino'];
export const CE = 'mat_ceramica';
export const CR = 'mat_cromado';
export const EL = 'mat_eletro';
export const PR = 'mat_preto';
export const VI = 'mat_vidro';

export function corpo(id: string, nome: string, papel: Corpo['papel'], forma: FormaCorpo, origem: Ponto3, material: string, rotacao?: Ponto3, vazio = false): Corpo {
  return {
    id,
    nome,
    papel,
    forma,
    quadro: { origem, ...(rotacao ? { rotacao } : {}) },
    material,
    ...(vazio ? { vazio: true } : {}),
    detalhe3d: MEDIO_FINO,
  };
}
