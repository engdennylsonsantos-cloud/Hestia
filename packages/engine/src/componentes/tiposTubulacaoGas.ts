import { TRECHO_MINIMO_ENTRE_CONEXOES } from './conformidadeConexoes.ts';
import type { TipoTubulacao } from './tiposTubulacao.ts';

/*
 * Tipo de tubulação da ficha M30 (Gás multicamada). Bitolas (DN, mm) e famílias: valor típico de mercado (conferir), dado editável.
 * Peça que a linha não tem fica com id vazio: o encontro vira aviso, nunca uma peça inventada.
 */
// CONFERIR: bitolas e comprimento de barra são valores típicos de mercado; a barra segue a nota `barra.comprimentoTubo`.
export const TIPOS_GAS: readonly TipoTubulacao[] = [
  {
    id: 'gas_multicamada',
    rotulo: 'Gás multicamada',
    dominio: 'gas',
    linha: 'gás multicamada',
    bitolas: [16, 20, 25, 32],
    trechoMinimoEntreConexoes: TRECHO_MINIMO_ENTRE_CONEXOES,
    paresDiretos: [],
    comprimentoBarraDaNota: true,
    regras: {
      tubo: 'fam_tubo_gas',
      curva90: 'fam_gas_joelho90',
      curva45: 'fam_gas_joelho45',
      te: 'fam_gas_te',
      juncao45: '',
      luva: 'fam_gas_luva',
      reducao: 'fam_gas_reducao',
      tampao: '',
      registro: 'fam_gas_registro',
    },
  },
];
