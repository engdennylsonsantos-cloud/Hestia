import type { Familia } from '../tipos.ts';
import { bloco, comprimento, nova } from './novosApoio.ts';
import { corposBaciaSanitaria, simboloCircularComMascara, simboloComMascara } from './mepCorposLoucas.ts';

/*
 * Novas louças sanitárias paramétricas realistas (ficha F7):
 * - Bacia sanitária com caixa acoplada (`fam_bacia_caixa_acoplada`)
 * - Mictório de louça (`fam_mictorio`)
 * - Bidê com misturador (`fam_bide`)
 */

const CE = 'mat_ceramica';
const CR = 'mat_cromado';
const MEDIO_FINO: ('medio' | 'fino')[] = ['medio', 'fino'];

function pecaNominal(detalhe: ('grosso' | 'medio' | 'fino')[] = ['grosso']) {
  return { ...bloco('nominal', 'Caixa nominal', '0', '0', '0', 'L', 'P', 'A', CE), detalhe3d: detalhe };
}

export const FAMILIA_BACIA_CAIXA_ACOPLADA: Familia = {
  ...nova({
    id: 'fam_bacia_caixa_acoplada',
    nome: 'Bacia sanitária com caixa acoplada',
    categoria: 'loucas',
    disciplina: 'hidrossanitario',
    descricao: 'Bacia sanitária de louça com pedestal esculpido, bojo côncavo, assento anatômico e caixa acoplada traseira com acionamento duplo.',
    etiqueta: 'louca',
    parametros: [
      comprimento('L', 'Largura', 380, 340, 440, 5),
      comprimento('P', 'Profundidade total', 680, 600, 760, 5),
      comprimento('A', 'Altura total (caixa)', 770, 700, 840, 5),
      comprimento('hB', 'Altura da bacia', 390, 350, 440, 5),
    ],
    pecas: [pecaNominal()],
    tipos: [
      { id: 'padrao', nome: 'Bacia caixa acoplada 380 × 680 × 770', valores: { L: 380, P: 680, A: 770, hB: 390 } },
      { id: 'compacta', nome: 'Bacia compacta 360 × 630 × 750', valores: { L: 360, P: 630, A: 750, hB: 380 } },
    ],
    tipoPadrao: 'padrao',
  }),
  corpos: corposBaciaSanitaria(true, 'P * 0.72'),
  corposSubstituemPecas3d: true,
  ligacoes: [
    { id: 'esgoto', nome: 'Saída de esgoto', dominio: 'esgoto', secao: 'redonda', posicao: ['L / 2', 'P - 300', '0'], direcao: ['0', '0', '-1'], diametro: '100', fluxo: 'saida' },
    { id: 'agua', nome: 'Entrada de água fria', dominio: 'agua_fria', secao: 'redonda', posicao: ['L * 0.2', 'P', '200'], direcao: ['0', '1', '0'], diametro: '20', fluxo: 'entrada' },
  ],
  simbolos: [
    simboloComMascara(
      [['0', 'P'], ['L', 'P'], ['L', 'P * 0.45'], ['L * 0.75', '0'], ['L * 0.25', '0'], ['0', 'P * 0.45']],
      [
        { tipo: 'polilinha', pontos: [['0', 'P * 0.72'], ['L', 'P * 0.72'], ['L', 'P'], ['0', 'P']], fechada: true },
        { tipo: 'circulo', centro: ['L / 2', 'P * 0.36'], raio: 'L * 0.32' },
        { tipo: 'circulo', centro: ['L / 2', 'P * 0.86'], raio: '18' },
      ],
    ),
  ],
  ifc: { classe: 'IFCSANITARYTERMINAL' },
};

export const FAMILIA_MICTORIO: Familia = {
  ...nova({
    id: 'fam_mictorio',
    nome: 'Mictório de louça',
    categoria: 'loucas',
    disciplina: 'hidrossanitario',
    descricao: 'Mictório suspenso de louça com nicho côncavo interno, abas laterais, válvula de descarga superior cromada e saída de esgoto.',
    hospedagem: 'parede',
    etiqueta: 'louca',
    parametros: [
      comprimento('L', 'Largura', 340, 280, 420, 5),
      comprimento('P', 'Profundidade', 320, 260, 400, 5),
      comprimento('A', 'Altura do corpo', 560, 450, 700, 5),
      comprimento('hInst', 'Altura da base', 600, 400, 800, 10),
    ],
    pecas: [{ ...bloco('nominal', 'Caixa nominal', '0', '0', 'hInst', 'L', 'P', 'A', CE), detalhe3d: ['grosso'] }],
    tipos: [{ id: 'padrao', nome: 'Mictório 340 × 320 × 560', valores: { L: 340, P: 320, A: 560, hInst: 600 } }],
    tipoPadrao: 'padrao',
  }),
  corposSubstituemPecas3d: true,
  corpos: [
      {
        id: 'corpo',
        nome: 'Corpo cerâmico',
        papel: 'corpo',
        forma: {
          tipo: 'extrusao',
          perfil: { tipo: 'retangulo', largura: 'L', altura: 'P', raioCanto: 'L * 0.38' },
          comprimento: 'A',
          arredondarArestas: '14',
        },
        quadro: { origem: ['L / 2', 'P / 2', 'hInst'] },
        material: CE,
        detalhe3d: MEDIO_FINO,
      },
      {
        id: 'nichoVazio',
        nome: 'Nicho interno',
        papel: 'generico',
        vazio: true,
        forma: {
          tipo: 'extrusao',
          perfil: { tipo: 'retangulo', largura: 'L * 0.68', altura: 'P * 0.72', raioCanto: 'L * 0.25' },
          comprimento: 'A * 0.68',
        },
        quadro: { origem: ['L / 2', 'P * 0.28', 'hInst + A * 0.22'] },
        detalhe3d: MEDIO_FINO,
      },
      {
        id: 'valvulaTopo',
        nome: 'Válvula superior',
        papel: 'conexao',
        forma: {
          tipo: 'revolucao',
          perfil: { tipo: 'poligono', pontos: [['0', '0'], ['20', '0'], ['20', '10'], ['12', '16'], ['12', '90'], ['0', '90']] },
          angulo: '360',
          segmentos: '16',
        },
        quadro: { origem: ['L / 2', 'P * 0.65', 'hInst + A - 5'] },
        material: CR,
        detalhe3d: MEDIO_FINO,
      },
      {
        id: 'crivo',
        nome: 'Ralo metálico',
        papel: 'conexao',
        forma: { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: '55', segmentos: '16' }, comprimento: '6' },
        quadro: { origem: ['L / 2', 'P * 0.36', 'hInst + A * 0.21'] },
        material: CR,
        detalhe3d: MEDIO_FINO,
      },
    ],
  ligacoes: [
    { id: 'agua', nome: 'Entrada de água fria', dominio: 'agua_fria', secao: 'redonda', posicao: ['L / 2', 'P', 'hInst + A'], direcao: ['0', '1', '0'], diametro: '20', fluxo: 'entrada' },
    { id: 'esgoto', nome: 'Saída de esgoto', dominio: 'esgoto', secao: 'redonda', posicao: ['L / 2', 'P', 'hInst + 60'], direcao: ['0', '1', '0'], diametro: '40', fluxo: 'saida' },
  ],
  simbolos: [
    simboloComMascara(
      [['0', 'P'], ['L', 'P'], ['L', 'P * 0.45'], ['L * 0.72', '0'], ['L * 0.28', '0'], ['0', 'P * 0.45']],
      [{ tipo: 'arco', centro: ['L / 2', 'P * 0.6'], raio: 'L * 0.34', deGraus: '180', ateGraus: '360' }, { tipo: 'circulo', centro: ['L / 2', 'P * 0.45'], raio: '18' }],
    ),
  ],
  ifc: { classe: 'IFCSANITARYTERMINAL' },
};

export const FAMILIA_BIDE: Familia = {
  ...nova({
    id: 'fam_bide',
    nome: 'Bidê de louça',
    categoria: 'loucas',
    disciplina: 'hidrossanitario',
    descricao: 'Bidê sanitário de piso com pedestal oval, cuba anatômica côncava e misturador cromado traseiro.',
    etiqueta: 'louca',
    parametros: [
      comprimento('L', 'Largura', 370, 330, 420, 5),
      comprimento('P', 'Profundidade', 560, 500, 640, 5),
      comprimento('A', 'Altura', 390, 350, 430, 5),
    ],
    pecas: [pecaNominal()],
    tipos: [{ id: 'padrao', nome: 'Bidê 370 × 560 × 390', valores: { L: 370, P: 560, A: 390 } }],
    tipoPadrao: 'padrao',
  }),
  corposSubstituemPecas3d: true,
  corpos: [
      {
        id: 'pedestal',
        nome: 'Pedestal',
        papel: 'corpo',
        forma: {
          tipo: 'transicao',
          perfilA: { tipo: 'retangulo', largura: 'L * 0.58', altura: 'P * 0.62', raioCanto: 'L * 0.22' },
          perfilB: { tipo: 'retangulo', largura: 'L', altura: 'P', raioCanto: 'L * 0.38' },
          comprimento: 'A * 0.65',
        },
        quadro: { origem: ['L / 2', 'P / 2', '0'] },
        material: CE,
        detalhe3d: MEDIO_FINO,
      },
      {
        id: 'borda',
        nome: 'Bojo superior',
        papel: 'corpo',
        forma: {
          tipo: 'extrusao',
          perfil: { tipo: 'retangulo', largura: 'L', altura: 'P', raioCanto: 'L * 0.38' },
          comprimento: 'A * 0.35',
          arredondarArestas: '10',
        },
        quadro: { origem: ['L / 2', 'P / 2', 'A * 0.65'] },
        material: CE,
        detalhe3d: MEDIO_FINO,
      },
      {
        id: 'cubaVazio',
        nome: 'Cavidade do bidê',
        papel: 'generico',
        vazio: true,
        forma: {
          tipo: 'transicao',
          perfilA: { tipo: 'retangulo', largura: 'L * 0.42', altura: 'P * 0.40', raioCanto: 'L * 0.16' },
          perfilB: { tipo: 'retangulo', largura: 'L * 0.72', altura: 'P * 0.64', raioCanto: 'L * 0.28' },
          comprimento: 'A * 0.50',
        },
        quadro: { origem: ['L / 2', 'P * 0.42', 'A * 0.52'] },
        detalhe3d: MEDIO_FINO,
      },
      {
        id: 'misturador',
        nome: 'Misturador cromado',
        papel: 'conexao',
        forma: {
          tipo: 'revolucao',
          perfil: { tipo: 'poligono', pontos: [['0', '0'], ['22', '0'], ['22', '12'], ['14', '20'], ['14', '75'], ['0', '75']] },
          angulo: '360',
          segmentos: '16',
        },
        quadro: { origem: ['L / 2', 'P * 0.86', 'A'] },
        material: CR,
        detalhe3d: MEDIO_FINO,
      },
    ],
  ligacoes: [
    { id: 'esgoto', nome: 'Saída de esgoto', dominio: 'esgoto', secao: 'redonda', posicao: ['L / 2', 'P * 0.45', '0'], direcao: ['0', '0', '-1'], diametro: '40', fluxo: 'saida' },
    { id: 'agua_fria', nome: 'Entrada de água fria', dominio: 'agua_fria', secao: 'redonda', posicao: ['L / 2 - 60', 'P', '180'], direcao: ['0', '1', '0'], diametro: '20', fluxo: 'entrada' },
    { id: 'agua_quente', nome: 'Entrada de água quente', dominio: 'agua_quente', secao: 'redonda', posicao: ['L / 2 + 60', 'P', '180'], direcao: ['0', '1', '0'], diametro: '22', fluxo: 'entrada' },
  ],
  simbolos: [
    simboloCircularComMascara('L / 2', 'P / 2', 'L / 2', 'P / 2', [
      { tipo: 'circulo', centro: ['L / 2', 'P * 0.44'], raio: 'L * 0.30' },
      { tipo: 'circulo', centro: ['L / 2', 'P * 0.82'], raio: '14' },
    ]),
  ],
  ifc: { classe: 'IFCSANITARYTERMINAL' },
};

export const LOUCAS_SANITARIAS: Familia[] = [FAMILIA_BACIA_CAIXA_ACOPLADA, FAMILIA_MICTORIO, FAMILIA_BIDE];
