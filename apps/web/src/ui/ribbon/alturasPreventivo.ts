import type { ChaveNotaPreventivo } from '@hestia/engine';

/*
 * Altura de instalação (nota do projeto) de cada dispositivo do preventivo de alarme e emergência (ficha M97). O programa grava `hInst`
 * ao colocar; detector fica no teto com o `hInst` do tipo (por isso não entra aqui). Quando a ficha M51 (colocação em caixa) chegar,
 * ela importa esta tabela em vez de criar outra.
 */
export const ALTURAS_PREVENTIVO: Readonly<Record<string, ChaveNotaPreventivo>> = {
  fam_inc_acionador_manual: 'incendio.acionador.altura',
  fam_inc_avisador_sonoro: 'incendio.avisador.altura',
  fam_inc_central_alarme: 'incendio.central.altura',
  fam_inc_bloco_emergencia: 'incendio.emergencia.altura',
};
