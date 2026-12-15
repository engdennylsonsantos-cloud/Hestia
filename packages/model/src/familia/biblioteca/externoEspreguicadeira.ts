import type { Familia } from '../tipos.ts';
import { corpo } from './mepCorposComum.ts';
import { bloco, comprimento, material, nova } from './novosApoio.ts';

/*
 * Espreguiçadeira de área externa (deck e prainha): estrutura de alumínio (ou madeira, por material editável), assento e encosto em
 * almofada. O encosto é reclinável: gira em torno de um eixo transversal no meio do comprimento. A FRENTE dos pés fica em y = 0 e a
 * cabeça em y = P. Medidas em mm e ângulo em graus; valor típico de mercado (conferir).
 */

const ESP_ALMOFADA = 60;
const Z_ASSENTO = 85;
const Z_EIXO = Z_ASSENTO + ESP_ALMOFADA;

export const FAMILIA_ESPREGUICADEIRA: Familia = {
  ...nova({
    id: 'fam_espreguicadeira',
    nome: 'Espreguiçadeira de área externa',
    categoria: 'mobiliario',
    disciplina: 'arquitetura',
    descricao:
      'Espreguiçadeira de área externa com estrutura de alumínio ou madeira, assento e encosto em almofada. O encosto reclina em torno de um eixo no meio do comprimento; com 0 graus fica deitada.',
    parametros: [
      comprimento('L', 'Largura', 700, 600, 800, 10),
      comprimento('P', 'Comprimento', 1950, 1800, 2100, 10),
      { id: 'ang', nome: 'Inclinação do encosto', tipo: 'angulo', escopo: 'instancia', padrao: 30, min: 0, max: 70, passo: 5, grupo: 'Dimensões' },
      comprimento('A', 'Altura máxima', 1400, 1200, 1600, 10),
      material('estrutura', 'Estrutura', 'comp_aluminio'),
      material('almofada', 'Almofada', 'comp_tecido_algodao'),
    ],
    pecas: [
      bloco('nominal', 'Caixa nominal', '0', '0', '0', 'L', 'P', 'A', 'estrutura', { detalhe3d: ['grosso'] }),
      bloco('pernaDE', 'Pé dianteiro esquerdo', '0', '0', '0', '40', '40', '60', 'estrutura'),
      bloco('pernaDD', 'Pé dianteiro direito', 'L - 40', '0', '0', '40', '40', '60', 'estrutura'),
      bloco('pernaTE', 'Pé traseiro esquerdo', '0', 'P * 0.5 - 40', '0', '40', '40', '60', 'estrutura'),
      bloco('pernaTD', 'Pé traseiro direito', 'L - 40', 'P * 0.5 - 40', '0', '40', '40', '60', 'estrutura'),
      bloco('trilhoE', 'Trilho lateral esquerdo', '0', '0', '60', '40', 'P * 0.9', '25', 'estrutura'),
      bloco('trilhoD', 'Trilho lateral direito', 'L - 40', '0', '60', '40', 'P * 0.9', '25', 'estrutura'),
      bloco('assento', 'Almofada do assento', '40', '0', String(Z_ASSENTO), 'L - 80', 'P * 0.5', String(ESP_ALMOFADA), 'almofada'),
    ],
    tipos: [
      { id: 'padrao', nome: 'Espreguiçadeira 0,70 × 1,95 m (30°)', valores: { L: 700, P: 1950, ang: 30 } },
      { id: 'larga', nome: 'Espreguiçadeira 0,80 × 2,10 m (40°)', valores: { L: 800, P: 2100, ang: 40 } },
    ],
    tipoPadrao: 'padrao',
  }),
  corpos: [
    corpo(
      'encosto',
      'Encosto reclinável',
      'tampa',
      {
        tipo: 'extrusao',
        perfil: { tipo: 'retangulo', largura: 'L - 80', altura: 'P * 0.5', raioCanto: '40' },
        comprimento: String(ESP_ALMOFADA),
        arredondarArestas: '12',
      },
      // Origem = centro do encosto menos meia espessura, pelo eixo do encosto (rotação em X).
      [
        'L / 2',
        `P * 0.5 + P * 0.25 * cos(ang) + ${ESP_ALMOFADA / 2} * sin(ang)`,
        `${Z_EIXO} + P * 0.25 * sin(ang) - ${ESP_ALMOFADA / 2} * cos(ang)`,
      ],
      'almofada',
      ['ang', '0', '0'],
    ),
  ],
  corposSubstituemPecas3d: false,
};

/** Espreguiçadeiras da Biblioteca base (área externa). */
export const ESPREGUICADEIRAS: Familia[] = [FAMILIA_ESPREGUICADEIRA];
