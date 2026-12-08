import type { Familia, Tipo } from '../tipos.ts';
import type { Corpo } from '../tiposCorpo.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Primitivo2D, Simbolo2D } from '../tiposRepresentacao.ts';
import { corpoEletrico, deEletrico, dimensao, familiaEletrica, ligacaoEletrica, parametroDnEletrico, parametroPotencia, parametroTensao, tiposDn } from './eletricaApoio.ts';
import { diametroEntradaKrona, entradasDeEletroduto } from './eletricaEntradas.ts';
import { comprimento } from './novosApoio.ts';

/*
 * Pontos elétricos de parede da 0.2.9 (ficha M50): tomada dupla, tomada de uso específico, interruptor paralelo, ponto de TV,
 * ponto de dados, ponto de telefone e sensor de presença. O corpo é um bloco retangular na face y = 0, de hInst (piso → fundo)
 * até hInst + A, com profundidade P para dentro da parede; o ponto de força e o eletroduto de alimentação saem do fundo
 * (y = P). O símbolo 2D de planta substitui a projeção automática (`substituiGeometria`). Medidas em mm; todos os números
 * são valor típico de mercado (conferir).
 *
 * Nenhuma função daqui sugere ponto: as famílias só existem na biblioteca e são colocadas à mão pela ferramenta da M51.
 * Caixa é física e circuito é lógico: uma caixa de parede pode receber dispositivos de circuitos diferentes.
 */

const HINST_TOMADA = comprimento('hInst', 'Altura de instalação (piso → fundo)', 300, 0, 2000, 10); // CONFERIR: valor típico de mercado (conferir)
const HINST_TOMADA_ESPECIFICA = comprimento('hInst', 'Altura de instalação (piso → fundo)', 300, 0, 2600, 10); // CONFERIR: valor típico de mercado (conferir)
const HINST_INTERRUPTOR = comprimento('hInst', 'Altura de instalação (piso → fundo)', 1300, 0, 2000, 10); // CONFERIR: valor típico de mercado (conferir)
const HINST_COMUNICACAO = comprimento('hInst', 'Altura de instalação (piso → fundo)', 300, 0, 2600, 10); // CONFERIR: valor típico de mercado (conferir)
const HINST_SENSOR = comprimento('hInst', 'Altura de instalação (piso → fundo)', 2200, 0, 2600, 10); // CONFERIR: valor típico de mercado (conferir)

/** Corpo do dispositivo: bloco L × A de profundidade P, face em y = 0 e base em `hInst`. Rx(−90°) leva a extrusão para +Y. */
function corpoDispositivo(nome: string): Corpo {
  return corpoEletrico('corpo', nome, 'corpo', { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: 'L', altura: 'A' }, comprimento: 'P' }, { origem: ['L / 2', '0', 'hInst + A / 2'], rotacao: ['-90', '0', '0'] });
}

/**
 * Ligações do dispositivo: ponto de força (a meia altura) e eletroduto do fundo (na base), ambos saindo para +Y, mais as
 * entradas laterais, de topo e de base. O diâmetro das entradas de eletroduto vem do catálogo, pelo DN do tipo.
 */
function ligacoesDispositivo(): Ligacao[] {
  return [
    ligacaoEletrica('forca', 'Ponto de força', 'eletrica_forca', ['L / 2', 'P', 'hInst + A / 2'], ['0', '1', '0'], { propriedades: { potencia: 'potencia', tensao: 'tensao' } }),
    ligacaoEletrica('eletroduto', 'Eletroduto de alimentação', 'eletroduto', ['L / 2', 'P', 'hInst'], ['0', '1', '0'], { diametro: diametroEntradaKrona() }),
    ...entradasDeEletroduto(['esq', 'dir', 'topo', 'base'], 'hInst + A / 2', 'hInst', 'hInst + A'),
  ];
}

/** Contorno L × P da face do dispositivo, comum a todos os símbolos de planta. */
function contorno(): Primitivo2D {
  return { tipo: 'polilinha', pontos: [['0', '0'], ['L', '0'], ['L', 'P'], ['0', 'P']], fechada: true };
}

/** Planta da tomada dupla: contorno L × P com quatro círculos (os dois polos e o terra de cada tomada). */
const SIMBOLO_TOMADA_DUPLA: Simbolo2D = {
  id: 'planta',
  nome: 'Planta da tomada dupla 2×(2P+T)',
  vistas: ['planta'],
  plano: 'xy',
  substituiGeometria: true,
  primitivos: [
    contorno(),
    { tipo: 'circulo', centro: ['L / 5', 'P / 2'], raio: 'P / 10' },
    { tipo: 'circulo', centro: ['2 * L / 5', 'P / 2'], raio: 'P / 10' },
    { tipo: 'circulo', centro: ['3 * L / 5', 'P / 2'], raio: 'P / 10' },
    { tipo: 'circulo', centro: ['4 * L / 5', 'P / 2'], raio: 'P / 10' },
  ],
};

/** Planta da tomada de uso específico: contorno L × P, círculo central e a sigla TUE. */
const SIMBOLO_TOMADA_ESPECIFICA: Simbolo2D = {
  id: 'planta',
  nome: 'Planta da tomada de uso específico',
  vistas: ['planta'],
  plano: 'xy',
  substituiGeometria: true,
  primitivos: [
    contorno(),
    { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: 'P / 4' },
    { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: '"TUE"', altura: 'P * 0.4' },
  ],
};

/** Planta do interruptor paralelo/intermediário: contorno L × P com a letra de comando no centro. */
const SIMBOLO_INTERRUPTOR_PARALELO: Simbolo2D = {
  id: 'planta',
  nome: 'Planta do interruptor paralelo e intermediário',
  vistas: ['planta'],
  plano: 'xy',
  substituiGeometria: true,
  primitivos: [
    contorno(),
    { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: '"S3"', altura: 'P * 0.6' },
  ],
};

/** Planta do ponto de TV: contorno L × P com a sigla TV. */
const SIMBOLO_PONTO_TV: Simbolo2D = {
  id: 'planta',
  nome: 'Planta do ponto de TV',
  vistas: ['planta'],
  plano: 'xy',
  substituiGeometria: true,
  primitivos: [
    contorno(),
    { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: '"TV"', altura: 'P * 0.5' },
  ],
};

/** Planta do ponto de dados: contorno L × P com a letra D. */
const SIMBOLO_PONTO_DADOS: Simbolo2D = {
  id: 'planta',
  nome: 'Planta do ponto de dados',
  vistas: ['planta'],
  plano: 'xy',
  substituiGeometria: true,
  primitivos: [
    contorno(),
    { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: '"D"', altura: 'P * 0.5' },
  ],
};

/** Planta do ponto de telefone: contorno L × P com a letra T. */
const SIMBOLO_PONTO_TELEFONE: Simbolo2D = {
  id: 'planta',
  nome: 'Planta do ponto de telefone',
  vistas: ['planta'],
  plano: 'xy',
  substituiGeometria: true,
  primitivos: [
    contorno(),
    { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: '"T"', altura: 'P * 0.5' },
  ],
};

/** Planta do sensor de presença de parede: contorno L × P, círculo central e a sigla SP. */
const SIMBOLO_SENSOR_PRESENCA: Simbolo2D = {
  id: 'planta',
  nome: 'Planta do sensor de presença de parede',
  vistas: ['planta'],
  plano: 'xy',
  substituiGeometria: true,
  primitivos: [
    contorno(),
    { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: 'P / 3' },
    { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: '"SP"', altura: 'P * 0.4' },
  ],
};

const TIPOS_TOMADA_ESPECIFICA: Tipo[] = [
  { id: 'tue_127', nome: 'Tomada de uso específico 20 A, 127 V (0,30 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 300, potencia: 1500, tensao: 127 } }, // CONFERIR: valor típico de mercado (conferir)
  { id: 'tue_220', nome: 'Tomada de uso específico 20 A, 220 V (0,30 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 300, potencia: 3000, tensao: 220 } }, // CONFERIR: valor típico de mercado (conferir)
  { id: 'ar_condicionado', nome: 'Tomada de ar-condicionado, 220 V (2,20 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 2200, potencia: 1800, tensao: 220 } }, // CONFERIR: valor típico de mercado (conferir)
  { id: 'forno', nome: 'Tomada de forno, 220 V (1,10 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 1100, potencia: 2500, tensao: 220 } }, // CONFERIR: valor típico de mercado (conferir)
];

const TIPOS_INTERRUPTOR_PARALELO: Tipo[] = [
  { id: 'paralelo', nome: 'Interruptor paralelo (S3) 80 × 50 × 80 (1,30 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 1300 } }, // CONFERIR: valor típico de mercado (conferir)
  { id: 'intermediario', nome: 'Interruptor intermediário (S4) 80 × 50 × 80 (1,30 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 1300 } }, // CONFERIR: valor típico de mercado (conferir)
];

/** Tomada dupla 2×(2P+T): dois pontos de tomada no mesmo espelho. */
export const FAMILIA_TOMADA_DUPLA: Familia = familiaEletrica({
  id: 'fam_tomada_dupla',
  nome: 'Tomada dupla 2×(2P+T)',
  categoria: 'dispositivo_eletrico',
  descricao:
    'Tomada dupla 2×(2P+T): bloco na face da parede a partir da altura de instalação hInst (0,30 m padrão), com dois pontos de tomada no mesmo espelho. Símbolo de planta com quatro círculos. Ponto de força e eletroduto saem do fundo. CONFERIR dimensões e potência.',
  hospedagem: 'parede',
  parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', 100), dimensao('A', 'Altura', 80), dimensao('P', 'Profundidade', 50), HINST_TOMADA, parametroPotencia(1000), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
  corpos: [corpoDispositivo('Tomada dupla')],
  ligacoes: ligacoesDispositivo(),
  ifc: { classe: 'IFCOUTLET' },
  tipos: tiposDn([20, 25], () => ({ L: 100, A: 80, P: 50, hInst: 300 })), // CONFERIR: valor típico de mercado (conferir)
  tipoPadrao: 'dn20',
  simbolos: [SIMBOLO_TOMADA_DUPLA],
});

/** Tomada de uso específico (2P+T, 20 A): chuveiro, ar-condicionado, forno e afins, com tipo por potência e tensão. */
export const FAMILIA_TOMADA_ESPECIFICA: Familia = familiaEletrica({
  id: 'fam_tomada_especifica',
  nome: 'Tomada de uso específico (2P+T, 20 A)',
  categoria: 'dispositivo_eletrico',
  descricao:
    'Tomada de uso específico 2P+T, 20 A: bloco na face da parede a partir de hInst (0,30 m padrão). Os tipos trazem potência, tensão e altura (127/220 V; ar-condicionado a 2,20 m; forno a 1,10 m). Símbolo de planta com círculo e a sigla TUE. Ponto de força e eletroduto saem do fundo. CONFERIR dimensões, potência e tensão.',
  hospedagem: 'parede',
  parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', 80), dimensao('A', 'Altura', 80), dimensao('P', 'Profundidade', 50), HINST_TOMADA_ESPECIFICA, parametroPotencia(3000), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
  corpos: [corpoDispositivo('Tomada de uso específico')],
  ligacoes: ligacoesDispositivo(),
  ifc: { classe: 'IFCOUTLET' },
  tipos: TIPOS_TOMADA_ESPECIFICA,
  tipoPadrao: 'tue_127',
  simbolos: [SIMBOLO_TOMADA_ESPECIFICA],
});

/** Interruptor paralelo e intermediário: um só símbolo de planta para os dois tipos de comando. */
export const FAMILIA_INTERRUPTOR_PARALELO: Familia = familiaEletrica({
  id: 'fam_interruptor_paralelo',
  nome: 'Interruptor paralelo e intermediário',
  categoria: 'dispositivo_eletrico',
  descricao:
    'Interruptor paralelo e intermediário de parede, em bloco na face da parede com hInst (1,30 m padrão). O tipo paralelo é o S3 e o intermediário é o S4, com o mesmo desenho de planta (S3). Ponto de força e eletroduto saem do fundo. CONFERIR dimensões e convenção do desenho.',
  hospedagem: 'parede',
  parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', 80), dimensao('A', 'Altura', 80), dimensao('P', 'Profundidade', 50), HINST_INTERRUPTOR, parametroPotencia(0), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
  corpos: [corpoDispositivo('Interruptor paralelo')],
  ligacoes: ligacoesDispositivo(),
  ifc: { classe: 'IFCSWITCHINGDEVICE' },
  tipos: TIPOS_INTERRUPTOR_PARALELO,
  tipoPadrao: 'paralelo',
  simbolos: [SIMBOLO_INTERRUPTOR_PARALELO],
});

/** Ponto de TV de parede: a carga real é informada ao colocar o ponto num circuito. */
export const FAMILIA_PONTO_TV: Familia = familiaEletrica({
  id: 'fam_ponto_tv',
  nome: 'Ponto de TV',
  categoria: 'dispositivo_eletrico',
  descricao:
    'Ponto de TV de parede, em bloco na face da parede a partir de hInst (0,30 m padrão; tipo alto a 2,00 m). Símbolo de planta com a sigla TV. Potência e tensão valem 0 W e 127 V: a carga real é informada pelo usuário ao colocar o ponto num circuito. CONFERIR dimensões e altura.',
  hospedagem: 'parede',
  parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', 80), dimensao('A', 'Altura', 80), dimensao('P', 'Profundidade', 50), HINST_COMUNICACAO, parametroPotencia(0), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
  corpos: [corpoDispositivo('Ponto de TV')],
  ligacoes: ligacoesDispositivo(),
  ifc: { classe: 'IFCOUTLET' },
  tipos: [
    { id: 'padrao', nome: 'Ponto de TV (0,30 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 300 } }, // CONFERIR: valor típico de mercado (conferir)
    { id: 'alto', nome: 'Ponto de TV alto (2,00 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 2000 } }, // CONFERIR: valor típico de mercado (conferir)
  ],
  tipoPadrao: 'padrao',
  simbolos: [SIMBOLO_PONTO_TV],
});

/** Ponto de dados de parede: a carga real é informada ao colocar o ponto num circuito. */
export const FAMILIA_PONTO_DADOS: Familia = familiaEletrica({
  id: 'fam_ponto_dados',
  nome: 'Ponto de dados',
  categoria: 'dispositivo_eletrico',
  descricao:
    'Ponto de dados de parede, em bloco na face da parede a partir de hInst (0,30 m padrão; tipo alto a 2,00 m). Símbolo de planta com a letra D. Potência e tensão valem 0 W e 127 V: a carga real é informada pelo usuário ao colocar o ponto num circuito. CONFERIR dimensões e altura.',
  hospedagem: 'parede',
  parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', 80), dimensao('A', 'Altura', 80), dimensao('P', 'Profundidade', 50), HINST_COMUNICACAO, parametroPotencia(0), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
  corpos: [corpoDispositivo('Ponto de dados')],
  ligacoes: ligacoesDispositivo(),
  ifc: { classe: 'IFCOUTLET' },
  tipos: [
    { id: 'padrao', nome: 'Ponto de dados (0,30 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 300 } }, // CONFERIR: valor típico de mercado (conferir)
    { id: 'alto', nome: 'Ponto de dados alto (2,00 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 2000 } }, // CONFERIR: valor típico de mercado (conferir)
  ],
  tipoPadrao: 'padrao',
  simbolos: [SIMBOLO_PONTO_DADOS],
});

/** Ponto de telefone de parede: a carga real é informada ao colocar o ponto num circuito. */
export const FAMILIA_PONTO_TELEFONE: Familia = familiaEletrica({
  id: 'fam_ponto_telefone',
  nome: 'Ponto de telefone',
  categoria: 'dispositivo_eletrico',
  descricao:
    'Ponto de telefone de parede, em bloco na face da parede a partir de hInst (0,30 m padrão). Símbolo de planta com a letra T. Potência e tensão valem 0 W e 127 V: a carga real é informada pelo usuário ao colocar o ponto num circuito. CONFERIR dimensões e altura.',
  hospedagem: 'parede',
  parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', 80), dimensao('A', 'Altura', 80), dimensao('P', 'Profundidade', 50), HINST_COMUNICACAO, parametroPotencia(0), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
  corpos: [corpoDispositivo('Ponto de telefone')],
  ligacoes: ligacoesDispositivo(),
  ifc: { classe: 'IFCOUTLET' },
  tipos: [{ id: 'padrao', nome: 'Ponto de telefone (0,30 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 300 } }], // CONFERIR: valor típico de mercado (conferir)
  tipoPadrao: 'padrao',
  simbolos: [SIMBOLO_PONTO_TELEFONE],
});

/** Sensor de presença de parede: não sugere nem escolhe o lugar; é só uma família para o usuário colocar. */
export const FAMILIA_SENSOR_PRESENCA: Familia = familiaEletrica({
  id: 'fam_sensor_presenca',
  nome: 'Sensor de presença de parede',
  categoria: 'dispositivo_eletrico',
  descricao:
    'Sensor de presença de parede, em bloco na face da parede a partir de hInst (2,20 m padrão). Símbolo de planta com círculo e a sigla SP. Potência e tensão valem 0 W e 127 V: a carga real é informada pelo usuário ao colocar o ponto num circuito. CONFERIR dimensões e altura.',
  hospedagem: 'parede',
  parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', 80), dimensao('A', 'Altura', 80), dimensao('P', 'Profundidade', 50), HINST_SENSOR, parametroPotencia(0), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
  corpos: [corpoDispositivo('Sensor de presença')],
  ligacoes: ligacoesDispositivo(),
  ifc: { classe: 'IFCSENSOR' },
  tipos: [{ id: 'padrao', nome: 'Sensor de presença de parede (2,20 m)', valores: { DN: 20, L: 80, A: 80, P: 50, hInst: 2200 } }], // CONFERIR: valor típico de mercado (conferir)
  tipoPadrao: 'padrao',
  simbolos: [SIMBOLO_SENSOR_PRESENCA],
});

/** Pontos elétricos de parede (ficha M50), na ordem da ficha. */
export const PONTOS_ELETRICOS: Familia[] = [
  FAMILIA_TOMADA_DUPLA,
  FAMILIA_TOMADA_ESPECIFICA,
  FAMILIA_INTERRUPTOR_PARALELO,
  FAMILIA_PONTO_TV,
  FAMILIA_PONTO_DADOS,
  FAMILIA_PONTO_TELEFONE,
  FAMILIA_SENSOR_PRESENCA,
];
