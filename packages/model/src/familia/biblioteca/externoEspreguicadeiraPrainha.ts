import type { Familia } from '../tipos.ts';
import { corpo } from './mepCorposComum.ts';
import { bloco, comprimento, derivado, material, nova } from './novosApoio.ts';

/*
 * Espreguiçadeira de prainha (para dentro d'água, deck molhado): peça inteiriça moldada em resina ou polietileno, sem almofada.
 * Uma base plana apoiada no fundo (z = 0) e o corpo moldado por cima: assento baixo que sobe até o eixo do encosto e encosto
 * reclinado pelo ângulo (padrão 38 graus). A FRENTE fica em y = 0 (pés) e a cabeça em y = P. O corpo é um perfil lateral
 * extrudado na largura, com as arestas arredondadas. Medidas em mm e ângulo em graus; valor típico de mercado (conferir).
 */

const ALTURA_BASE = 40;
const Z_ASSENTO_FRENTE = 110;
const Z_ASSENTO_EIXO = 230;

export const FAMILIA_ESPREGUICADEIRA_PRAINHA: Familia = nova({
  id: 'fam_espreguicadeira_prainha',
  nome: 'Espreguiçadeira de prainha',
  categoria: 'mobiliario',
  disciplina: 'arquitetura',
  descricao:
    "Espreguiçadeira de prainha para dentro d'água: peça inteiriça moldada em resina, base apoiada no fundo, assento baixo e encosto reclinável por ângulo. Sem almofada.",
  parametros: [
    comprimento('L', 'Largura', 650, 580, 750, 10),
    comprimento('P', 'Comprimento', 1800, 1650, 1950, 10),
    { id: 'ang', nome: 'Inclinação do encosto', tipo: 'angulo', escopo: 'instancia', padrao: 38, min: 30, max: 45, passo: 1, grupo: 'Dimensões' },
    derivado('lEncosto', 'Comprimento do encosto', 'P * 0.46'),
    derivado('vEixo', 'Posição do eixo do encosto', 'P - lEncosto * cos(ang)'),
    derivado('zTopo', 'Altura do topo do encosto', `${Z_ASSENTO_EIXO} + lEncosto * sin(ang)`),
    material('matCorpo', 'Resina do corpo', 'comp_branco_eletrico'),
    material('matBase', 'Base', 'comp_aco_preto_fosco'),
  ],
  pecas: [bloco('base', 'Base contínua', '0', '0', '0', 'L', 'P', `${ALTURA_BASE}`, 'matBase')],
  corpos: [
    corpo(
      'corpo',
      'Corpo moldado (assento e encosto)',
      'generico',
      {
        tipo: 'extrusao',
        // Perfil lateral: u = altura (z), v = comprimento (y). A rotação de -90 graus em Y leva a extrusão de x = L para x = 0.
        perfil: {
          tipo: 'poligono',
          pontos: [
            [`${ALTURA_BASE}`, '0'],
            [`${ALTURA_BASE}`, 'P'],
            ['zTopo', 'P'],
            [`${Z_ASSENTO_EIXO}`, 'vEixo'],
            [`${Z_ASSENTO_FRENTE}`, '0'],
          ],
          raioCanto: '30',
        },
        comprimento: 'L',
        arredondarArestas: '40',
      },
      ['L', '0', '0'],
      'matCorpo',
      ['0', '-90', '0'],
    ),
  ],
  tipos: [
    { id: 'padrao', nome: 'Espreguiçadeira de prainha 0,65 × 1,80 m (38°)', valores: { L: 650, P: 1800, ang: 38 } },
    { id: 'larga', nome: 'Espreguiçadeira de prainha 0,75 × 1,95 m (35°)', valores: { L: 750, P: 1950, ang: 35 } },
  ],
  tipoPadrao: 'padrao',
});

/** Espreguiçadeiras de prainha da Biblioteca base (para dentro d'água). */
export const ESPREGUICADEIRAS_PRAINHA: Familia[] = [FAMILIA_ESPREGUICADEIRA_PRAINHA];
