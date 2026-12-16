import { TRECHO_MINIMO_ENTRE_CONEXOES } from './conformidadeConexoes.ts';
import type { TipoTubulacao } from './tiposTubulacao.ts';

/*
 * Tipo de tubulação da ficha M30 (Incêndio aço). Bitolas (DN, mm) e famílias: valor típico de mercado (conferir), dado editável.
 * Peça que a linha não tem fica com id vazio: o encontro vira aviso, nunca uma peça inventada.
 */
// CONFERIR: bitolas e comprimento de barra são valores típicos de mercado; a barra segue a nota `barra.comprimentoTubo`.
export const TIPOS_INCENDIO: readonly TipoTubulacao[] = [
  {
    id: 'incendio_aco',
    rotulo: 'Incêndio aço',
    dominio: 'incendio',
    linha: 'incêndio em aço',
    bitolas: [25, 32, 40, 50, 65, 75, 100],
    trechoMinimoEntreConexoes: TRECHO_MINIMO_ENTRE_CONEXOES,
    paresDiretos: [],
    comprimentoBarraDaNota: true,
    regras: {
      tubo: 'fam_tubo_inc',
      curva90: 'fam_inc_joelho90',
      curva45: 'fam_inc_joelho45',
      te: 'fam_inc_te',
      juncao45: '',
      luva: 'fam_inc_luva',
      reducao: 'fam_inc_reducao',
      tampao: '',
      registro: 'fam_inc_registro_gaveta',
    },
  },
];
