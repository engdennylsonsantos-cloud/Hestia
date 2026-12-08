import type { Familia, Parametro } from '../tipos.ts';
import type { Corpo } from '../tiposCorpo.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Simbolo2D } from '../tiposRepresentacao.ts';
import { corpoEletrico, deEletrico, dimensao, familiaEletrica, ligacaoEletrica, parametroDnEletrico, parametroPotencia, parametroTensao, tiposDn } from './eletricaApoio.ts';
import { diametroEntradaKrona, entradasDeEletroduto } from './eletricaEntradas.ts';
import { comprimento } from './novosApoio.ts';

/*
 * Detecção e alarme de incêndio (ficha M92): detectores de teto (fumaça e temperatura) e dispositivos de parede (acionador
 * manual, avisador sonoro, central de alarme e bloco de iluminação de emergência). São pontos que o usuário coloca: nenhuma
 * função os posiciona sozinha. Ponto de força e eletroduto alimentam os circuitos de alarme e de emergência (M00).
 * Eixos: face do dispositivo na parede em y = 0; X é a largura (L); Z é a altura (A).
 * CONFERIR: valor típico de mercado (conferir) em dimensões, alturas, potências e tensões.
 */

/** Altura de instalação de um dispositivo de parede: base em `hInst`, topo em `hInst + A`. CONFERIR: valor típico de mercado (conferir). */
function hinstParede(padrao: number): Parametro {
  return comprimento('hInst', 'Altura de instalação (piso → fundo)', padrao, 0, 4000, 10);
}

/** Corpo do dispositivo de parede: bloco L × A de profundidade P, face em y = 0 e base em `hInst`. */
function corpoDispositivo(nome: string): Corpo {
  return corpoEletrico('corpo', nome, 'corpo', { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: 'L', altura: 'A' }, comprimento: 'P' }, { origem: ['L / 2', '0', 'hInst + A / 2'], rotacao: ['-90', '0', '0'] });
}

/** Ligações do dispositivo de parede: força e eletroduto pelo fundo (+Y) e entradas laterais, de topo e de base. */
function ligacoesDispositivo(): Ligacao[] {
  return [
    ligacaoEletrica('forca', 'Ponto de força', 'eletrica_forca', ['L / 2', 'P', 'hInst + A / 2'], ['0', '1', '0'], { propriedades: { potencia: 'potencia', tensao: 'tensao' } }),
    ligacaoEletrica('eletroduto', 'Eletroduto de alimentação', 'eletroduto', ['L / 2', 'P', 'hInst'], ['0', '1', '0'], { diametro: diametroEntradaKrona() }),
    ...entradasDeEletroduto(['esq', 'dir', 'topo', 'base'], 'hInst + A / 2', 'hInst', 'hInst + A'),
  ];
}

/** Símbolo de planta do dispositivo de parede: retângulo L × P com o texto no centro. */
function simboloParede(texto: string): Simbolo2D {
  return {
    id: 'planta',
    nome: `Planta do dispositivo (${texto})`,
    vistas: ['planta'],
    plano: 'xy',
    substituiGeometria: true,
    primitivos: [
      { tipo: 'polilinha', pontos: [['0', '0'], ['L', '0'], ['L', 'P'], ['0', 'P']], fechada: true },
      { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: `"${texto}"`, altura: 'P * 0.6' },
    ],
  };
}

/** Parâmetros comuns dos dispositivos de parede (bitola, dimensões, altura de instalação, potência e tensão). */
function parametrosParede(L: number, A: number, P: number, hInst: number, potencia: number): Parametro[] {
  return [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Largura', L), dimensao('A', 'Altura', A), dimensao('P', 'Profundidade', P), hinstParede(hInst), parametroPotencia(potencia), parametroTensao()]; // CONFERIR: valor típico de mercado (conferir)
}

/** Família de detector de teto: corpo cilíndrico de diâmetro L e altura A, com símbolo de planta circular e sigla. */
function familiaDetector(id: string, nome: string, sigla: string, descricao: string): Familia {
  return familiaEletrica({
    id,
    nome,
    categoria: 'dispositivo_eletrico',
    descricao,
    hospedagem: 'nivel',
    parametros: [parametroDnEletrico([20, 25], 20), deEletrico(), dimensao('L', 'Diâmetro', 100), dimensao('A', 'Altura', 40), dimensao('P', 'Diâmetro (= L)', 100), comprimento('hInst', 'Altura de instalação (piso → base)', 2600, 1500, 4000, 10), parametroPotencia(0), parametroTensao()], // CONFERIR: valor típico de mercado (conferir)
    corpos: [corpoEletrico('corpo', 'Detector', 'corpo', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'L' }, comprimento: 'A' }, { origem: ['L / 2', 'P / 2', 'hInst'] })],
    ligacoes: [
      ligacaoEletrica('forca', 'Ponto de força', 'eletrica_forca', ['L / 2', 'P / 2', 'hInst + A'], ['0', '0', '1']),
      ligacaoEletrica('eletroduto', 'Eletroduto de alimentação', 'eletroduto', ['L / 2', 'P', 'hInst + A / 2'], ['0', '1', '0'], { diametro: diametroEntradaKrona() }),
      ...entradasDeEletroduto(['esq', 'dir', 'frente'], 'hInst + A / 2', 'hInst', 'hInst + A'),
    ],
    ifc: { classe: 'IFCSENSOR' },
    tipos: tiposDn([20, 25], () => ({ L: 100, A: 40, P: 100, hInst: 2600 })), // CONFERIR: valor típico de mercado (conferir)
    tipoPadrao: 'dn20',
    simbolos: [
      {
        id: 'planta',
        nome: `Planta do detector (${sigla})`,
        vistas: ['planta'],
        plano: 'xy',
        substituiGeometria: true,
        primitivos: [
          { tipo: 'circulo', centro: ['L / 2', 'P / 2'], raio: 'L / 2' },
          { tipo: 'texto', posicao: ['L / 2', 'P / 2'], texto: `"${sigla}"`, altura: 'L * 0.4' },
        ],
      },
    ],
  });
}

/** Família de dispositivo de parede: bloco L × A × P, símbolo retangular e sigla. */
function familiaParede(id: string, nome: string, sigla: string, descricao: string, L: number, A: number, P: number, hInst: number, potencia: number): Familia {
  return familiaEletrica({
    id,
    nome,
    categoria: 'dispositivo_eletrico',
    descricao,
    hospedagem: 'parede',
    parametros: parametrosParede(L, A, P, hInst, potencia),
    corpos: [corpoDispositivo(nome)],
    ligacoes: ligacoesDispositivo(),
    ifc: { classe: 'IFCALARM' },
    tipos: tiposDn([20, 25], () => ({ L, A, P, hInst })), // CONFERIR: valor típico de mercado (conferir)
    tipoPadrao: 'dn20',
    simbolos: [simboloParede(sigla)],
  });
}

/** Detector de fumaça de teto (símbolo DF). */
export const FAMILIA_DETECTOR_FUMACA: Familia = familiaDetector(
  'fam_inc_detector_fumaca',
  'Detector de fumaça',
  'DF',
  'Detector de fumaça de teto, corpo cilíndrico de diâmetro L e altura A, com ponto de força no topo e eletroduto pela lateral. Símbolo de planta DF. CONFERIR dimensões e potência.',
);

/** Detector de temperatura de teto (símbolo DT). */
export const FAMILIA_DETECTOR_TEMPERATURA: Familia = familiaDetector(
  'fam_inc_detector_temperatura',
  'Detector de temperatura',
  'DT',
  'Detector de temperatura de teto, corpo cilíndrico de diâmetro L e altura A, com ponto de força no topo e eletroduto pela lateral. Símbolo de planta DT. CONFERIR dimensões e potência.',
);

/** Acionador manual de alarme de parede (símbolo AM). */
export const FAMILIA_ACIONADOR_MANUAL: Familia = familiaParede(
  'fam_inc_acionador_manual',
  'Acionador manual de alarme',
  'AM',
  'Acionador manual de alarme em bloco na face da parede, com altura de instalação hInst. Ponto de força e eletroduto saem do fundo. Símbolo de planta AM. CONFERIR dimensões e potência.',
  90,
  90,
  40,
  1200,
  0,
);

/** Avisador sonoro de parede (símbolo AV). */
export const FAMILIA_AVISADOR_SONORO: Familia = familiaParede(
  'fam_inc_avisador_sonoro',
  'Avisador sonoro',
  'AV',
  'Avisador sonoro de alarme em bloco na face da parede, com altura de instalação hInst. Ponto de força e eletroduto saem do fundo. Símbolo de planta AV. CONFERIR dimensões e potência.',
  100,
  100,
  60,
  2200,
  10,
);

/** Central de alarme de parede (símbolo CA). */
export const FAMILIA_CENTRAL_ALARME: Familia = familiaParede(
  'fam_inc_central_alarme',
  'Central de alarme',
  'CA',
  'Central de alarme em bloco na face da parede, com altura de instalação hInst. Ponto de força e eletroduto saem do fundo. Símbolo de planta CA. CONFERIR dimensões e potência.',
  300,
  400,
  100,
  1500,
  50,
);

/** Bloco de iluminação de emergência de parede (símbolo BE). */
export const FAMILIA_BLOCO_EMERGENCIA: Familia = familiaParede(
  'fam_inc_bloco_emergencia',
  'Bloco de iluminação de emergência',
  'BE',
  'Bloco de iluminação de emergência em bloco na face da parede, com altura de instalação hInst. Ponto de força e eletroduto saem do fundo. Símbolo de planta BE. CONFERIR dimensões e potência.',
  300,
  120,
  60,
  2200,
  6,
);

/** Detecção e alarme: detectores de teto e dispositivos de parede (ficha M92). */
export const INCENDIO_DETECCAO: Familia[] = [FAMILIA_DETECTOR_FUMACA, FAMILIA_DETECTOR_TEMPERATURA, FAMILIA_ACIONADOR_MANUAL, FAMILIA_AVISADOR_SONORO, FAMILIA_CENTRAL_ALARME, FAMILIA_BLOCO_EMERGENCIA];
