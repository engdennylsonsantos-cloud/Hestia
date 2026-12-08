import { TRECHO_MINIMO_ENTRE_CONEXOES } from './conformidadeConexoes.ts';
import type { TipoTubulacao } from './tiposTubulacao.ts';

/*
 * Tipo de tubulação da ficha M30 (Pluvial PVC). Bitolas (DN, mm) e famílias: valor típico de mercado (conferir), dado editável.
 * Peça que a linha não tem fica com id vazio: o encontro vira aviso, nunca uma peça inventada.
 */
// CONFERIR: bitolas e comprimento de barra são valores típicos de mercado; a barra segue a nota `barra.comprimentoTubo`.
export const TIPOS_PLUVIAL: readonly TipoTubulacao[] = [
  {
    id: 'pluvial_pvc',
    rotulo: 'Pluvial PVC',
    dominio: 'pluvial',
    linha: 'pluvial PVC',
    bitolas: [50, 75, 100, 150],
    trechoMinimoEntreConexoes: TRECHO_MINIMO_ENTRE_CONEXOES,
    paresDiretos: [],
    comprimentoBarraDaNota: true,
    declividadeNota: { chave: () => 'decl.pluvial', sinal: -1 },
    regras: {
      tubo: 'fam_tubo_pluvial',
      curva90: 'fam_pluvial_curva90',
      curva45: 'fam_pluvial_curva45',
      te: 'fam_pluvial_te',
      juncao45: 'fam_pluvial_juncao45',
      luva: 'fam_pluvial_luva',
      reducao: 'fam_pluvial_reducao',
      tampao: 'fam_pluvial_tampao',
    },
  },
];
