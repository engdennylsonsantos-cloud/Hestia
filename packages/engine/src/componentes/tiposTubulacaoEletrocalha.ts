import { TRECHO_MINIMO_ENTRE_CONEXOES } from './conformidadeConexoes.ts';
import type { TipoTubulacao } from './tiposTubulacao.ts';

/*
 * Tipo de tubulação da ficha M30 (Eletrocalha metálica). Bitolas (DN, mm) e famílias: valor típico de mercado (conferir), dado editável.
 * Peça que a linha não tem fica com id vazio: o encontro vira aviso, nunca uma peça inventada.
 */
// CONFERIR: bitolas e comprimento de barra são valores típicos de mercado; a barra segue a nota `barra.comprimentoTubo`.
export const TIPOS_ELETROCALHA: readonly TipoTubulacao[] = [
  {
    id: 'eletrocalha_metalica',
    rotulo: 'Eletrocalha metálica',
    dominio: 'eletrocalha',
    linha: 'eletrocalha metálica',
    bitolas: null,
    trechoMinimoEntreConexoes: TRECHO_MINIMO_ENTRE_CONEXOES,
    paresDiretos: [],
    comprimentoBarraDaNota: true,
    semConexoes: false, // sem DN: a calha é de seção retangular, o tipo não restringe bitola
    regras: {
      tubo: 'fam_eletrocalha_reta',
      curva90: 'fam_eletrocalha_curva',
      curva45: '',
      te: 'fam_eletrocalha_te',
      juncao45: '',
      luva: '',
      reducao: '',
      tampao: '',
    },
  },
];
