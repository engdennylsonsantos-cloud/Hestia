import type { Familia } from '../tipos.ts';
import { bloco, comprimento, derivado, material, nova } from './novosApoio.ts';

/*
 * Churrasqueira de bancada para a varanda gourmet: corpo em alvenaria revestida, tampo de pedra, grelha de aço sobre o fogo e coifa
 * de inox com chaminé até o teto. Sem ligações: a churrasqueira é a carvão ou lenha. A FRENTE fica em y = 0. Medidas em mm; valor
 * típico de mercado (conferir).
 */

const TAMPO_ESP = 30;

export const FAMILIA_CHURRASQUEIRA_BANCADA: Familia = nova({
  id: 'fam_churrasqueira_bancada',
  nome: 'Churrasqueira de bancada com coifa',
  categoria: 'equipamento',
  disciplina: 'arquitetura',
  descricao:
    'Churrasqueira de bancada em alvenaria revestida, com tampo de pedra, grelha de aço sobre o fogo e coifa de inox com chaminé até o teto. Para varanda gourmet; a frente fica em y = 0.',
  parametros: [
    comprimento('L', 'Largura', 1200, 900, 1800, 10),
    comprimento('P', 'Profundidade', 600, 500, 800, 10),
    comprimento('A', 'Altura da bancada', 900, 850, 1000, 10),
    comprimento('hCoifa', 'Altura da coifa', 700, 500, 900, 10),
    derivado('cW', 'Largura da chaminé', 'min(400, L * 0.3)'),
    derivado('hCh', 'Altura da chaminé', 'max(300, 2600 - A - hCoifa)'),
    material('matAlvenaria', 'Revestimento da alvenaria', 'comp_offwhite'),
    material('matTampo', 'Tampo', 'comp_calacatta'),
    material('matAco', 'Grelha e coifa', 'comp_aco_preto_fosco'),
  ],
  pecas: [
    bloco('alvenaria', 'Alvenaria revestida', '0', '0', '0', 'L', 'P', `A - ${TAMPO_ESP}`, 'matAlvenaria'),
    bloco('tampo', 'Tampo de pedra', '0', '0', `A - ${TAMPO_ESP}`, 'L', 'P', `${TAMPO_ESP}`, 'matTampo'),
    bloco('grelha', 'Grelha de aço', 'L * 0.1', 'P * 0.15', 'A', 'L * 0.8', 'P * 0.7', '10', 'matAco'),
    bloco('apoioCoifa', 'Painel de apoio da coifa', 'L * 0.1', 'P * 0.85', 'A', 'L * 0.8', 'P * 0.15', 'hCoifa - 120', 'matAco'),
    bloco('copa', 'Copa da coifa', '0', '0', 'A + hCoifa - 120', 'L', 'P', '120', 'matAco'),
    bloco('chamine', 'Chaminé da coifa', '(L - cW) / 2', 'P * 0.3', 'A + hCoifa', 'cW', 'P * 0.4', 'hCh', 'matAco'),
  ],
  tipos: [
    { id: 'padrao', nome: 'Churrasqueira 1,20 m', valores: { L: 1200, P: 600, A: 900, hCoifa: 700 } },
    { id: 'compacta', nome: 'Churrasqueira 0,90 m', valores: { L: 900, P: 550, A: 900, hCoifa: 600 } },
    { id: 'grande', nome: 'Churrasqueira 1,60 m', valores: { L: 1600, P: 650, A: 900, hCoifa: 800 } },
  ],
  tipoPadrao: 'padrao',
});

/** Churrasqueiras da Biblioteca base (varanda gourmet). */
export const CHURRASQUEIRAS: Familia[] = [FAMILIA_CHURRASQUEIRA_BANCADA];
