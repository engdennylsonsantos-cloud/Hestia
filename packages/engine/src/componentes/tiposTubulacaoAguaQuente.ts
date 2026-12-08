import { TRECHO_MINIMO_ENTRE_CONEXOES } from './conformidadeConexoes.ts';
import type { TipoTubulacao } from './tiposTubulacao.ts';

/*
 * Tipo de tubulação da ficha M30 (Água quente CPVC). Bitolas (DN, mm) e famílias: valor típico de mercado (conferir), dado editável.
 * Peça que a linha não tem fica com id vazio: o encontro vira aviso, nunca uma peça inventada.
 */
// CONFERIR: bitolas e comprimento de barra são valores típicos de mercado; a barra segue a nota `barra.comprimentoTubo`.
export const TIPOS_AGUA_QUENTE: readonly TipoTubulacao[] = [
  {
    id: 'agua_quente_cpvc',
    rotulo: 'Água quente CPVC',
    dominio: 'agua_quente',
    linha: 'água quente CPVC',
    bitolas: [15, 22, 28, 35, 42, 54],
    trechoMinimoEntreConexoes: TRECHO_MINIMO_ENTRE_CONEXOES,
    paresDiretos: [],
    comprimentoBarraDaNota: true,
    regras: {
      tubo: 'fam_tubo_aq',
      curva90: 'fam_aq_joelho90',
      curva45: 'fam_aq_joelho45',
      te: 'fam_aq_te',
      juncao45: '',
      luva: 'fam_aq_luva',
      reducao: 'fam_aq_reducao',
      tampao: '',
      registro: 'fam_aq_registro_gaveta',
      valvula: 'fam_aq_registro_pressao',
    },
  },
];
