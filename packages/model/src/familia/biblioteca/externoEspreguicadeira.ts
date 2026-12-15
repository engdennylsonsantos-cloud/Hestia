import type { Familia } from '../tipos.ts';
import { corpo } from './mepCorposComum.ts';
import { bloco, booleano, comprimento, material, nova } from './novosApoio.ts';

/*
 * Espreguiçadeira de área externa (deck e prainha). Estrutura de alumínio (ou madeira, por material editável) sobre pernas, com
 * trilhos laterais, travessa e eixo do encosto; assento em ripas de madeira; encosto em almofada de volume arredondado. O encosto
 * é reclinável: gira em torno do eixo transversal no meio do comprimento (a metade da frente é o assento). A FRENTE dos pés fica
 * em y = 0 e a cabeça em y = P. Rodinhas opcionais nos pés dianteiros (o parâmetro levanta essas pernas). Medidas em mm e ângulo
 * em graus; valor típico de mercado (conferir).
 */

const TRILHO = 40;
const Z_TRILHO = 120;
const Z_RIPAS = Z_TRILHO + TRILHO;
const N_RIPAS = 11;
const ESP_ALMOFADA = 80;
const RODA = 50;

export const FAMILIA_ESPREGUICADEIRA: Familia = {
  ...nova({
    id: 'fam_espreguicadeira',
    nome: 'Espreguiçadeira de área externa',
    categoria: 'mobiliario',
    disciplina: 'arquitetura',
    descricao:
      'Espreguiçadeira de área externa com estrutura de alumínio ou madeira, assento em ripas e encosto em almofada de volume arredondado. O encosto reclina em torno de um eixo no meio do comprimento; com 0 graus fica deitada. Rodinhas opcionais.',
    parametros: [
      comprimento('L', 'Largura', 700, 600, 800, 10),
      comprimento('P', 'Comprimento', 1950, 1800, 2100, 10),
      { id: 'ang', nome: 'Inclinação do encosto', tipo: 'angulo', escopo: 'instancia', padrao: 30, min: 0, max: 70, passo: 5, grupo: 'Dimensões' },
      booleano('rodinhas', 'Rodinhas nos pés dianteiros', false),
      material('estrutura', 'Estrutura de alumínio', 'comp_aluminio'),
      material('ripas', 'Ripas do assento', 'comp_freijo'),
      material('almofada', 'Almofada do encosto', 'comp_tecido_algodao'),
      material('rodas', 'Rodinhas', 'comp_preto_fosco'),
    ],
    pecas: [
      bloco('pernaDE', 'Pé dianteiro esquerdo', '0', '0', `rodinhas ? ${RODA} : 0`, '40', '40', `rodinhas ? ${Z_TRILHO - RODA} : ${Z_TRILHO}`, 'estrutura'),
      bloco('pernaDD', 'Pé dianteiro direito', 'L - 40', '0', `rodinhas ? ${RODA} : 0`, '40', '40', `rodinhas ? ${Z_TRILHO - RODA} : ${Z_TRILHO}`, 'estrutura'),
      bloco('pernaTE', 'Pé traseiro esquerdo', '0', 'P * 0.5 - 40', '0', '40', '40', `${Z_TRILHO}`, 'estrutura'),
      bloco('pernaTD', 'Pé traseiro direito', 'L - 40', 'P * 0.5 - 40', '0', '40', '40', `${Z_TRILHO}`, 'estrutura'),
      bloco('trilhoE', 'Trilho lateral esquerdo', '0', '0', `${Z_TRILHO}`, `${TRILHO}`, 'P * 0.5', `${TRILHO}`, 'estrutura'),
      bloco('trilhoD', 'Trilho lateral direito', 'L - 40', '0', `${Z_TRILHO}`, `${TRILHO}`, 'P * 0.5', `${TRILHO}`, 'estrutura'),
      bloco('travessa', 'Travessa central', '40', 'P * 0.25 - 20', `${Z_TRILHO}`, 'L - 80', '40', '40', 'estrutura'),
      bloco('eixoEncosto', 'Eixo do encosto', '40', 'P * 0.5 - 20', `${Z_TRILHO}`, 'L - 80', '40', '40', 'estrutura'),
      bloco('ripa', 'Ripa do assento', '40', '(i - 1) * (P * 0.5 - 40) / 10', `${Z_RIPAS}`, 'L - 80', '40', '20', 'ripas', { repetir: `${N_RIPAS}` }),
    ],
    tipos: [
      { id: 'padrao', nome: 'Espreguiçadeira 0,70 × 1,95 m (30°)', valores: { L: 700, P: 1950, ang: 30 } },
      { id: 'larga', nome: 'Espreguiçadeira 0,80 × 2,10 m (40°)', valores: { L: 800, P: 2100, ang: 40 } },
    ],
    tipoPadrao: 'padrao',
  }),
  corpos: [
    // Encosto: almofada de volume arredondado, com a origem no eixo do encosto (rotação em X pelo ângulo).
    corpo(
      'almofada',
      'Almofada do encosto reclinável',
      'tampa',
      {
        tipo: 'extrusao',
        perfil: { tipo: 'retangulo', largura: 'L - 80', altura: 'P * 0.5', raioCanto: '60' },
        comprimento: String(ESP_ALMOFADA),
        arredondarArestas: '30',
      },
      ['L / 2', 'P * 0.5 + P * 0.25 * cos(ang)', `${Z_RIPAS} + P * 0.25 * sin(ang)`],
      'almofada',
      ['ang', '0', '0'],
    ),
    // Rodinhas (opcionais): eixo transversal sob cada pé dianteiro; o cilindro gira 90 graus em Y para ficar ao longo de X.
    { ...corpo('rodaE', 'Rodinha esquerda', 'generico', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: `${RODA}`, segmentos: '24' }, comprimento: '15' }, ['12.5', '20', `${RODA / 2}`], 'rodas', ['0', '90', '0']), quando: 'rodinhas' },
    { ...corpo('rodaD', 'Rodinha direita', 'generico', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: `${RODA}`, segmentos: '24' }, comprimento: '15' }, ['L - 27.5', '20', `${RODA / 2}`], 'rodas', ['0', '90', '0']), quando: 'rodinhas' },
  ],
  corposSubstituemPecas3d: false,
};

/** Espreguiçadeiras da Biblioteca base (área externa). */
export const ESPREGUICADEIRAS: Familia[] = [FAMILIA_ESPREGUICADEIRA];
