import type { Familia } from '../tipos.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import type { DominioLigacao, FluxoLigacao, Ligacao } from '../tiposLigacao.ts';
import type { ClasseIfc } from '../tiposRepresentacao.ts';
import { simboloComMascara } from './mepCorposLoucas.ts';
import { corpo } from './mepCorposComum.ts';
import { bloco, comprimento, nova } from './novosApoio.ts';

/*
 * Ducha de teto com registro (área de banho): cabeça quadrada de chuva presa ao teto por braço em tubo que sai da parede, e o
 * registro misturador de parede logo abaixo do braço, com as duas entradas (água fria e quente) na parede (y = P). A FRENTE fica
 * em y = 0 e a PAREDE em y = P. O box de vidro é outra família (`banhoBox.ts`). Medidas em mm; valor típico de mercado (conferir).
 */

const METAL = 'comp_cromado';
const INOX = 'comp_inox_escovado';
const CLASSE: ClasseIfc = 'IFCSANITARYTERMINAL';

function ligacaoPonto(id: string, nome: string, dominio: DominioLigacao, sistema: string, fluxo: FluxoLigacao, posicao: Ponto3, direcao: Ponto3, diametro: string): Ligacao {
  return { id, nome, dominio, sistema, secao: 'redonda', posicao, direcao, diametro, fluxo };
}

/** Ducha de teto quadrada (chuva) com braço de teto e registro de parede. */
export const FAMILIA_DUCHA_TETO: Familia = {
  ...nova({
    id: 'fam_ducha_teto',
    nome: 'Ducha de teto quadrada com registro',
    categoria: 'loucas',
    disciplina: 'hidrossanitario',
    descricao:
      'Ducha de teto quadrada (chuva) presa à parede do fundo por braço em tubo, com a cabeça sob o teto da área de banho, e registro misturador de parede logo abaixo do braço. A parede fica em y = P; água fria e quente entram por ela.',
    hospedagem: 'parede',
    etiqueta: 'louca',
    parametros: [
      comprimento('L', 'Lado da cabeça', 250, 200, 300, 10),
      comprimento('P', 'Projeção da parede', 400, 350, 600, 10),
      comprimento('A', 'Espessura da cabeça', 30, 20, 60, 5),
      comprimento('hInst', 'Altura da face inferior da cabeça', 2200, 1900, 2600, 10),
      comprimento('hReg', 'Altura do registro', 1100, 900, 1300, 10),
    ],
    pecas: [bloco('nominal', 'Caixa nominal da cabeça', '0', 'P - L', 'hInst', 'L', 'L', 'A', METAL, { detalhe3d: ['grosso'] })],
    tipos: [
      { id: 'padrao', nome: 'Ducha de teto 250 mm (2,20 m)', valores: { L: 250, P: 400, A: 30, hInst: 2200, hReg: 1100 } },
      { id: 'grande', nome: 'Ducha de teto 300 mm (2,30 m)', valores: { L: 300, P: 450, A: 35, hInst: 2300, hReg: 1100 } },
    ],
    tipoPadrao: 'padrao',
  }),
  corpos: [
    corpo('canopla', 'Canopla do braço', 'conexao', { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: '60', altura: '60', raioCanto: '8' }, comprimento: '10' }, ['L / 2', 'P', 'hInst + A + 90'], METAL, ['90', '0', '0']),
    corpo(
      'braco',
      'Braço de teto',
      'tubo',
      {
        tipo: 'varredura',
        perfil: { tipo: 'circulo', diametro: '22', segmentos: '12' },
        caminho: {
          pontos: [
            ['L / 2', 'P', 'hInst + A + 90'],
            ['L / 2', 'P - L / 2', 'hInst + A + 90'],
            ['L / 2', 'P - L / 2', 'hInst + A + 12'],
          ],
          raios: ['20'],
          segmentosPorCurva: '8',
        },
      },
      ['0', '0', '0'],
      METAL,
    ),
    corpo('cabeca', 'Cabeça quadrada', 'corpo', { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: 'L', altura: 'L', raioCanto: '14' }, comprimento: 'A' }, ['L / 2', 'P - L / 2', 'hInst'], METAL),
    corpo('face', 'Face de saída', 'visor', { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: 'L - 24', altura: 'L - 24', raioCanto: '8' }, comprimento: '3' }, ['L / 2', 'P - L / 2', 'hInst - 3'], INOX),
    corpo('regCanopla', 'Canopla do registro', 'conexao', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: '70', segmentos: '20' }, comprimento: '10' }, ['L / 2', 'P', 'hReg'], METAL, ['90', '0', '0']),
    corpo('regVolante', 'Volante do registro', 'generico', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: '44', segmentos: '16' }, comprimento: '22' }, ['L / 2', 'P - 10', 'hReg'], METAL, ['90', '0', '0']),
  ],
  corposSubstituemPecas3d: true,
  ligacoes: [
    ligacaoPonto('agua_fria', 'Entrada de água fria (registro)', 'agua_fria', 'Água fria', 'entrada', ['L / 2 - 20', 'P', 'hReg'], ['0', '1', '0'], '20'),
    ligacaoPonto('agua_quente', 'Entrada de água quente (registro)', 'agua_quente', 'Água quente', 'entrada', ['L / 2 + 20', 'P', 'hReg'], ['0', '1', '0'], '22'),
  ],
  simbolos: [
    simboloComMascara(
      [['0', 'P - L'], ['L', 'P - L'], ['L', 'P'], ['0', 'P']],
      [
        { tipo: 'polilinha', pontos: [['24', 'P - L + 24'], ['L - 24', 'P - L + 24'], ['L - 24', 'P - 24'], ['24', 'P - 24']], fechada: true },
        { tipo: 'circulo', centro: ['L / 2', 'P - L / 2'], raio: '20' },
      ],
    ),
  ],
  ifc: { classe: CLASSE },
};

/** Lista da área de banho (ficha 0.2.9): a ducha de teto com registro. */
export const DUCHAS: Familia[] = [FAMILIA_DUCHA_TETO];

