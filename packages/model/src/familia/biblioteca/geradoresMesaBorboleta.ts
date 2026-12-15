import type { Familia, Parametro, Peca } from '../tipos.ts';
import type { Corpo, Perfil } from '../tiposCorpo.ts';
import { bloco, nova } from './novosApoio.ts';
import { caixa, cilindro } from './geradoresFormas.ts';
import { alca, calc, comCorposNo3d, comVeio, medida, opcao, simNao, veio } from './geradoresApoio.ts';
import { MAD, METAIS } from './geradoresMesa.ts';

/*
 * Mesa de abas, a "borboleta" (0.2.9): tampo central oval-alongado com duas abas curvas rebatíveis nos lados longos, presas
 * por dobradiça. Abertas, as abas completam uma elipse de L × (P + 2 × aba) e cada uma se apoia numa asa giratória (tábua
 * de bordo côncavo que gira 90° em torno de um pino). Fechadas, as abas pendem rente à borda e as asas ficam recolhidas junto
 * da travessa. Quatro pernas torneadas em gaiola (blocos quadrados no topo e no pé, vaso entre eles), travessas torneadas
 * no nível do pé e travessas altas (saia) ligadas por encaixe. Medidas em mm; o parâmetro `aberta` escolhe o estado.
 */

const ESPESSURA_PERNA = '55';
const N = 14;
const f4 = (x: number): string => x.toFixed(4); // units-ok: expressão geométrica paramétrica

function parametros(): Parametro[] {
  return [
    medida('L', 'Comprimento do tampo', 1200, 600, 2000),
    medida('A', 'Altura', 740, 300, 1000),
    medida('P', 'Largura com as abas fechadas', 600, 350, 1000),
    simNao('aberta', 'Abas abertas', true),
    medida('aba', 'Largura de cada aba', 220, 100, 500, 10),
    medida('espTampo', 'Espessura do tampo', 28, 20, 45, 1),
    opcao('acab', 'Tampo e abas', 'comp_nogueira', MAD),
    opcao('acabPes', 'Pernas, travessas e asas', 'comp_nogueira', MAD),
    opcao('acabMetal', 'Dobradiças e pinos', 'comp_laton', METAIS),
    veio(),
    calc('hB', 'Altura da base', 'A - espTampo'),
    calc('W', 'Largura total com as abas abertas', 'P + 2 * aba'),
    calc('xe', 'Meio comprimento da linha de dobra', '(L / 2) * sqrt(max(0, 1 - (P / W) * (P / W)))'),
    calc('dx', 'Afastamento das pernas em X', 'max(60, xe - 60)'),
    calc('dy', 'Afastamento das pernas em Y', 'max(30, P / 2 - 55)'),
    calc('hAsa', 'Altura da asa giratória', 'min(220, hB * 0.35)'),
    calc('yPino', 'Posição do pino da asa (a partir do eixo)', 'P / 2 - 51'),
    calc('corrida', 'Comprimento da asa', '(P / 2 - yPino) + aba * 0.7'),
    calc('avisoAltura', 'Altura fora do usual para mesa de apoio (650 a 780 mm).', 'A < 650 || A > 780 ? 1 : 0'),
    calc('avisoAba', 'Aba maior que o tampo central: a mesa pode tombar aberta.', 'aba > P ? 1 : 0'),
    calc('avisoPernas', 'Tampo curto demais para as pernas em gaiola: aumente o comprimento.', 'xe < 160 ? 1 : 0'),
  ];
}

function pecas(): Peca[] {
  const E = 'acabPes';
  const pe = (id: string, nome: string, x: string, y: string): Peca => bloco(id, nome, x, y, '0', ESPESSURA_PERNA, ESPESSURA_PERNA, 'hB', E);
  return [
    bloco('tampoCentral', 'Tampo central', '0', '0', 'hB', 'L', 'P', 'espTampo', 'acab', { papel: 'tampo', veio: 'a' }),
    pe('pe1', 'Perna frontal esquerda', 'L / 2 - dx - 27.5', 'P / 2 - dy - 27.5'),
    pe('pe2', 'Perna frontal direita', 'L / 2 + dx - 27.5', 'P / 2 - dy - 27.5'),
    pe('pe3', 'Perna traseira esquerda', 'L / 2 - dx - 27.5', 'P / 2 + dy - 27.5'),
    pe('pe4', 'Perna traseira direita', 'L / 2 + dx - 27.5', 'P / 2 + dy - 27.5'),
  ].map((p) => comVeio(p));
}

/** Meia-elipse de uma aba: pontos (x, d) com d medido a partir da linha de dobra, mais densos perto da ponta. Sinal `s` = +1 ou -1. */
function perfilAba(s: 1 | -1): Perfil {
  const direita: Array<[string, string]> = [];
  const esquerda: Array<[string, string]> = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const d = `aba * ${f4(1 - (1 - t) * (1 - t))}`;
    const q = `((P / 2 + ${d}) / (W / 2))`;
    const x = `(L / 2) * sqrt(max(0, 1 - ${q} * ${q}))`;
    direita.push([x, s === 1 ? d : `-(${d})`]);
    if (k < N) esquerda.unshift([`-(${x})`, s === 1 ? d : `-(${d})`]);
  }
  const pontos = [...direita, ...esquerda];
  return { tipo: 'poligono', pontos: s === 1 ? pontos : pontos.reverse() };
}

/** Tampo central: faixa de largura P da elipse L × W (extremos curvos, lados retos). Origem no centro do tampo. */
function perfilCentral(): Perfil {
  const direita: Array<[string, string]> = [];
  const esquerda: Array<[string, string]> = [];
  for (let k = 0; k <= N; k++) {
    const y = `P * ${f4(-0.5 + k / N)}`;
    const q = `(2 * ${y} / W)`;
    const x = `(L / 2) * sqrt(max(0, 1 - ${q} * ${q}))`;
    direita.push([x, y]);
    esquerda.unshift([`-(${x})`, y]);
  }
  return { tipo: 'poligono', pontos: [...direita, ...esquerda] };
}

/** Perna torneada (revolução em torno do eixo da perna): pé de bolacha, vaso, anéis e pescoço entre os blocos quadrados. */
function pernaTorneada(): Corpo {
  const zT = '(hB - 90)';
  const u = `(${zT} - 165)`;
  const z = (fr: number): string => `165 + ${u} * ${f4(fr)}`;
  const perfil: Perfil = {
    tipo: 'poligono',
    pontos: [
      ['0', '0'], ['15', '0'], ['17', '8'], ['14', '20'], ['12', '30'], ['12', '135'],
      ['21', '135'], ['21', '150'], ['17', '165'],
      ['22', z(0.12)], ['27', z(0.3)], ['26', z(0.4)], ['18', z(0.58)], ['16', z(0.63)], ['20', z(0.66)], ['20', z(0.7)], ['16', z(0.73)],
      ['22', z(0.85)], ['24', z(0.9)], ['16', z(0.97)], ['16', zT], ['0', zT],
    ],
  };
  const xi = '((i == 1 || i == 3) ? (L / 2 - dx) : (L / 2 + dx))';
  const yi = '((i <= 2) ? (P / 2 - dy) : (P / 2 + dy))';
  return {
    id: 'pernaTorneada', nome: 'Perna torneada em gaiola', papel: 'corpo',
    forma: { tipo: 'revolucao', perfil, angulo: '360', segmentos: '32' },
    quadro: { origem: [xi, yi, '0'] }, material: 'acabPes', repetir: '4', variarVeio: 'cruzado',
  };
}

/** Travessa torneada deitada: revolução com anéis nas pontas e bojo no meio, de comprimento `len`. */
function travessaTorneada(id: string, nome: string, origem: [string, string, string], rotacao: [string, string, string], len: string): Corpo {
  const p = (r: number, fr: number): [string, string] => [String(r), `(${len}) * ${f4(fr)}`];
  return {
    id, nome, papel: 'corpo',
    forma: {
      tipo: 'revolucao', angulo: '360', segmentos: '24',
      perfil: { tipo: 'poligono', pontos: [p(0, 0), p(14, 0), p(14, 0.16), p(19, 0.18), p(19, 0.23), p(14, 0.25), p(14, 0.4), p(21, 0.5), p(14, 0.6), p(14, 0.75), p(19, 0.77), p(19, 0.82), p(14, 0.84), p(14, 1), p(0, 1)] },
    },
    quadro: { origem, rotacao }, material: 'acabPes', repetir: '2',
  };
}

/** Asa giratória: tábua vertical de bordo inferior côncavo, em torno de um pino; fechada, recolhida junto da travessa. */
function asa(id: string, nome: string, lado: 1 | -1): Corpo {
  // Perfil (u = corrida, v = altura): pivô embaixo, topo plano e bordo inferior em arco côncavo até o pivô.
  const arco: Array<[string, string]> = [];
  const M = 10;
  for (let k = 0; k <= M; k++) {
    const t = k / M;
    arco.push([`corrida * ${f4(1 - t)}`, `hAsa - hAsa * (1 - sqrt(max(0, 1 - ${f4(t * t)})))`]);
  }
  return {
    id, nome, papel: 'corpo',
    forma: { tipo: 'extrusao', perfil: { tipo: 'poligono', pontos: [['0', 'hAsa'], ['corrida', 'hAsa'], ...arco.slice(1)].reverse() as Array<[string, string]> }, comprimento: '18' },
    quadro: { origem: ['L / 2', `P / 2 + ${lado} * yPino`, 'hB - hAsa'], rotacao: ['90', '0', lado === 1 ? '(aberta ? 90 : 0)' : '(aberta ? -90 : 180)'] },
    material: 'acabPes', variarVeio: 'tabuas',
  };
}

function corpos(): Corpo[] {
  const aresta = 'min(3, espTampo / 2 - 1)';
  const out: Corpo[] = [];
  out.push({
    id: 'tampoCentralCorpo', nome: 'Tampo central', papel: 'corpo',
    forma: { tipo: 'extrusao', perfil: perfilCentral(), comprimento: 'espTampo', arredondarArestas: aresta },
    quadro: { origem: ['L / 2', 'P / 2', 'hB'] }, material: 'acab',
  });
  // Abas: abertas, planas e coplanares com o tampo; fechadas, giradas 90° em torno da linha de dobra e pendentes rente à borda.
  out.push(
    {
      id: 'abaTras', nome: 'Aba traseira', papel: 'corpo',
      forma: { tipo: 'extrusao', perfil: perfilAba(1), comprimento: 'espTampo', arredondarArestas: aresta },
      quadro: { origem: ['L / 2', 'P', 'aberta ? hB : hB + espTampo'], rotacao: ['aberta ? 0 : -90', '0', '0'] }, material: 'acab', variarVeio: 'tabuas',
    },
    {
      id: 'abaFrente', nome: 'Aba frontal', papel: 'corpo',
      forma: { tipo: 'extrusao', perfil: perfilAba(-1), comprimento: 'espTampo', arredondarArestas: aresta },
      quadro: { origem: ['L / 2', '0', 'aberta ? hB : hB + espTampo'], rotacao: ['aberta ? 0 : 90', '0', '0'] }, material: 'acab', variarVeio: 'tabuas',
    },
  );
  // Dobradiça: barra metálica ao longo da linha de dobra (i = 1 frontal, 2 traseira).
  out.push(caixa('dobradicaAba', 'Dobradiça da aba', 'L / 2', '(i == 1) ? 0 : P', 'hB + espTampo - 12', 'xe * 1.2', '12', '12', '3', '1', 'acabMetal', { repetir: '2' }));
  // Gaiola: blocos quadrados no topo e no pé de cada perna, perna torneada entre eles.
  const xi = '((i == 1 || i == 3) ? (L / 2 - dx) : (L / 2 + dx))';
  const yi = '((i <= 2) ? (P / 2 - dy) : (P / 2 + dy))';
  out.push(
    pernaTorneada(),
    caixa('blocoTopoPerna', 'Bloco superior da perna', xi, yi, 'hB - 90', ESPESSURA_PERNA, ESPESSURA_PERNA, '90', '2', '2', 'acabPes', { repetir: '4', variarVeio: 'cruzado' }),
    caixa('blocoPePerna', 'Bloco inferior da perna', xi, yi, '20', ESPESSURA_PERNA, ESPESSURA_PERNA, '115', '2', '2', 'acabPes', { repetir: '4', variarVeio: 'cruzado' }),
  );
  // Travessas torneadas no nível do pé: duas longas (i = 1 frontal, 2 traseira) e duas curtas (i = 1 esquerda, 2 direita).
  out.push(
    travessaTorneada('travessaLonga', 'Travessa torneada longa', ['L / 2 - dx', '(i == 1) ? (P / 2 - dy) : (P / 2 + dy)', '75'], ['0', '90', '0'], '2 * dx'),
    travessaTorneada('travessaCurta', 'Travessa torneada curta', ['(i == 1) ? (L / 2 - dx) : (L / 2 + dx)', 'P / 2 - dy', '75'], ['-90', '0', '0'], '2 * dy'),
  );
  // Saia alta (travessas): duas longas, cada uma em dois trechos com vão central para a asa passar, e duas curtas.
  const yLado = (s: 1 | -1): string => `P / 2 + ${s} * (dy + 27.5 - 11)`;
  const vao = 44;
  for (const [s, nome, id] of [[-1, 'frontal', 'F'], [1, 'traseira', 'T']] as const) {
    out.push(
      caixa(`saia${id}E`, `Saia ${nome} (trecho esquerdo)`, `(L / 2 - dx + L / 2 - ${vao / 2}) / 2`, yLado(s), 'hB - 75', `(L / 2 - ${vao / 2}) - (L / 2 - dx)`, '22', '70', '2', '1', 'acabPes'),
      caixa(`saia${id}D`, `Saia ${nome} (trecho direito)`, `(L / 2 + ${vao / 2} + L / 2 + dx) / 2`, yLado(s), 'hB - 75', `(L / 2 + dx) - (L / 2 + ${vao / 2})`, '22', '70', '2', '1', 'acabPes'),
    );
  }
  out.push(
    caixa('saiaE', 'Saia lateral esquerda', 'L / 2 - dx - 27.5 + 11', 'P / 2', 'hB - 75', '22', '2 * dy', '70', '2', '1', 'acabPes'),
    caixa('saiaD', 'Saia lateral direita', 'L / 2 + dx + 27.5 - 11', 'P / 2', 'hB - 75', '22', '2 * dy', '70', '2', '1', 'acabPes'),
  );
  // Asas giratórias com pino metálico.
  out.push(
    asa('asaFrente', 'Asa giratória frontal', -1),
    asa('asaTras', 'Asa giratória traseira', 1),
    cilindro('pinoAsaF', 'Pino da asa frontal', 'L / 2', 'P / 2 - yPino', 'hB - hAsa', '12', 'hAsa', '1', 'acabMetal'),
    cilindro('pinoAsaT', 'Pino da asa traseira', 'L / 2', 'P / 2 + yPino', 'hB - hAsa', '12', 'hAsa', '1', 'acabMetal'),
  );
  return out;
}

export const TIPOS_MESA_BORBOLETA: Familia['tipos'] = [
  { id: 'borboleta_aberta', nome: 'Borboleta oval aberta, 1,20 × 1,04', valores: { aberta: true } },
  { id: 'borboleta_fechada', nome: 'Borboleta oval fechada, 1,20 × 0,60', valores: { aberta: false } },
  { id: 'borboleta_lateral', nome: 'Borboleta de apoio aberta, 0,90 × 0,80', valores: { L: 900, P: 450, A: 650, aba: 175, aberta: true } },
];

export const FAMILIA_GERADOR_MESA_ABAS: Familia = comCorposNo3d(nova({
  id: 'fam_gerador_mesa_abas',
  nome: 'Mesa de abas (borboleta)',
  categoria: 'mobiliario',
  descricao: 'Mesa borboleta: tampo central com duas abas curvas rebatíveis presas por dobradiça (abertas ou fechadas), asas giratórias de apoio, pernas torneadas em gaiola e travessas torneadas.',
  parametros: parametros(),
  pecas: pecas(),
  corpos: corpos(),
  alcas: [
    alca('alcaComprimentoBorboleta', 'L', ['L', 'P / 2', 'A + 10'], 'x', 1000, { passo: 50 }),
    alca('alcaAbaBorboleta', 'aba', ['L / 2', '-aba', 'hB + espTampo + 10'], 'y', 1000, { sentido: -1, passo: 10, quando: 'aberta' }),
  ],
  ferragens: [{ id: 'dobradica_aba', nome: 'Dobradiça de aba rebatível', quantidade: '2' }, { id: 'pino_asa', nome: 'Pino da asa giratória', quantidade: '2' }],
  tipos: TIPOS_MESA_BORBOLETA,
  tipoPadrao: 'borboleta_aberta',
}));
