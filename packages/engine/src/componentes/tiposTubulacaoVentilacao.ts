import { TRECHO_MINIMO_ENTRE_CONEXOES } from './conformidadeConexoes.ts';
import type { TipoTubulacao } from './tiposTubulacao.ts';

/*
 * Tipo de tubulação da ficha M30 (Ventilação PVC). Bitolas (DN, mm) e famílias: valor típico de mercado (conferir), dado editável.
 * Peça que a linha não tem fica com id vazio: o encontro vira aviso, nunca uma peça inventada.
 */
// CONFERIR: bitolas são valores típicos de mercado; o comprimento da barra segue a nota `barra.comprimentoTubo` (`tipoComEdicao`).
export const TIPOS_VENTILACAO: readonly TipoTubulacao[] = [
  {
    id: 'vent_pvc',
    rotulo: 'Ventilação PVC',
    dominio: 'ventilacao',
    linha: 'ventilação PVC',
    bitolas: [40, 50, 75, 100],
    trechoMinimoEntreConexoes: TRECHO_MINIMO_ENTRE_CONEXOES,
    paresDiretos: [],
    comprimentoBarraDaNota: true,
    declividadeNota: { chave: () => 'decl.ventilacao', sinal: 1 }, // o ramal sobe para a coluna
    regras: {
      tubo: 'fam_tubo_vent',
      curva90: 'fam_vent_curva90',
      curva45: 'fam_vent_curva45',
      te: 'fam_vent_te',
      juncao45: 'fam_vent_juncao45',
      luva: 'fam_vent_luva',
      reducao: 'fam_vent_reducao',
      tampao: 'fam_vent_tampao',
    },
  },
];
