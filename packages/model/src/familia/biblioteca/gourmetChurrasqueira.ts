import type { Familia } from '../tipos.ts';
import { corpo } from './mepCorposComum.ts';
import { bloco, booleano, comprimento, derivado, enumerado, material, nova, placaY } from './novosApoio.ts';

/*
 * Churrasqueira normal (alvenaria revestida) para a varanda gourmet, de piso ao teto. Volume único: base maciça com porta
 * para lenha, boca retangular frontal na altura de trabalho (peitoril) com câmara de fogo, braseiro, grelha e espeto dentro
 * dela; acima da boca o corpo segue fechado e estreita em tronco de pirâmide até a laje (a chaminé). A FRENTE fica em y = 0.
 * Medidas em mm; valor típico de mercado (conferir).
 */

const ESP_PORTA = 18;
const ESP_REFRAT = 30;
const ALTURA_BRASEIRO = 60;
const FRACAO_BOCA = 0.8;
const FRACAO_CAMARA = 0.6;
const FRACAO_CHAMINE = 0.6;

export const FAMILIA_CHURRASQUEIRA_BANCADA: Familia = nova({
  id: 'fam_churrasqueira_bancada',
  nome: 'Churrasqueira com chaminé',
  categoria: 'equipamento',
  disciplina: 'arquitetura',
  descricao:
    'Churrasqueira de alvenaria revestida, do piso ao teto: boca frontal com braseiro, grelha e espeto, porta de lenha na base e chaminé estreitando até a laje; pode subir até a cobertura mais uma folga, furando as lajes e telhados que atravessa, com chapéu opcional na saída. A frente fica em y = 0.',
  parametros: [
    comprimento('L', 'Largura', 1200, 900, 1800, 10),
    comprimento('P', 'Profundidade', 600, 500, 800, 10),
    comprimento('A', 'Altura total (piso ao teto)', 2800, 1800, 20000, 10),
    comprimento('peitoril', 'Altura do peitoril da boca', 900, 850, 1000, 10),
    comprimento('alturaBoca', 'Altura da boca', 600, 500, 700, 10),
    enumerado('restricaoTopo', 'Restrição de topo', 'ateCobertura', [['alturaFixa', 'Altura fixa'], ['ateCobertura', 'Até a cobertura']]),
    comprimento('acimaCobertura', 'Acima da cobertura (X)', 600, 0, 6000, 10),
    comprimento('folgaFuro', 'Folga do furo (por lado)', 20, 0, 300, 5),
    booleano('chapeu', 'Chapéu/coifa na saída', true),
    derivado('bw', 'Largura da boca', `L * ${FRACAO_BOCA}`),
    derivado('xo', 'Início da boca (da esquerda)', '(L - bw) / 2'),
    derivado('zt', 'Topo da boca', 'peitoril + alturaBoca'),
    derivado('dCam', 'Profundidade da câmara de fogo', `P * ${FRACAO_CAMARA}`),
    material('matAlvenaria', 'Revestimento da alvenaria', 'comp_concreto'),
    material('matRefrat', 'Refratário da câmara (interior escuro)', 'comp_preto_fosco'),
    material('matBraseiro', 'Braseiro, grelha e espeto', 'comp_aco_preto_fosco'),
    material('matPorta', 'Porta de lenha', 'comp_carvalho'),
  ],
  pecas: [
    bloco('base', 'Base maciça', '0', `${ESP_PORTA}`, '0', 'L', `P - ${ESP_PORTA}`, 'peitoril', 'matAlvenaria'),
    placaY('portaLenha', 'Porta de lenha', 'porta', `L * 0.12`, '0', '80', `L * 0.76`, 'peitoril - 160', `${ESP_PORTA}`, 'matPorta'),
    bloco('baseFrenteE', 'Base à esquerda da porta de lenha', '0', '0', '80', 'L * 0.12', `${ESP_PORTA}`, 'peitoril - 160', 'matAlvenaria'),
    bloco('baseFrenteD', 'Base à direita da porta de lenha', 'L * 0.88', '0', '80', 'L * 0.12', `${ESP_PORTA}`, 'peitoril - 160', 'matAlvenaria'),
    bloco('baseFrenteInf', 'Base abaixo da porta de lenha', '0', '0', '0', 'L', `${ESP_PORTA}`, '80', 'matAlvenaria'),
    bloco('baseFrenteSup', 'Base acima da porta de lenha', '0', '0', 'peitoril - 80', 'L', `${ESP_PORTA}`, '80', 'matAlvenaria'),
    bloco('ladoE', 'Alvenaria à esquerda da boca', '0', '0', 'peitoril', 'xo', 'P', 'alturaBoca', 'matAlvenaria'),
    bloco('ladoD', 'Alvenaria à direita da boca', 'xo + bw', '0', 'peitoril', 'L - xo - bw', 'P', 'alturaBoca', 'matAlvenaria'),
    bloco('fundoCamara', 'Fundo da câmara', 'xo', 'dCam', 'peitoril', 'bw', 'P - dCam', 'alturaBoca', 'matAlvenaria'),
    bloco('revestimentoE', 'Revestimento refratário da parede esquerda', 'xo', '0', `peitoril + ${ALTURA_BRASEIRO}`, `${ESP_REFRAT}`, 'dCam - ' + ESP_REFRAT, `alturaBoca - ${ALTURA_BRASEIRO + ESP_REFRAT}`, 'matRefrat'),
    bloco('revestimentoD', 'Revestimento refratário da parede direita', `xo + bw - ${ESP_REFRAT}`, '0', `peitoril + ${ALTURA_BRASEIRO}`, `${ESP_REFRAT}`, 'dCam - ' + ESP_REFRAT, `alturaBoca - ${ALTURA_BRASEIRO + ESP_REFRAT}`, 'matRefrat'),
    bloco('revestimentoFundo', 'Revestimento refratário do fundo', 'xo', `dCam - ${ESP_REFRAT}`, `peitoril + ${ALTURA_BRASEIRO}`, 'bw', `${ESP_REFRAT}`, `alturaBoca - ${ALTURA_BRASEIRO}`, 'matRefrat'),
    bloco('revestimentoTeto', 'Revestimento refratário do teto', 'xo', '0', `zt - ${ESP_REFRAT}`, 'bw', `dCam - ${ESP_REFRAT}`, `${ESP_REFRAT}`, 'matRefrat'),
    bloco('braseiro', 'Braseiro (refratário)', 'xo', '0', 'peitoril', 'bw', 'dCam', `${ALTURA_BRASEIRO}`, 'matRefrat'),
    bloco('grelha', 'Barra da grelha', 'xo + bw * 0.05', 'dCam * 0.05 + (i - 1) * dCam * 0.1', `peitoril + ${ALTURA_BRASEIRO + 120}`, 'bw * 0.9', '12', '8', 'matBraseiro', { repetir: '9' }),
    bloco('espeto', 'Espeto', 'xo + bw * 0.05', 'dCam * 0.5', `peitoril + ${ALTURA_BRASEIRO + 200}`, 'bw * 0.9', '14', '14', 'matBraseiro'),
    bloco('chapeu', 'Chapéu da chaminé (coifa)', 'L * 0.14', 'P * 0.14', 'A - 160', 'L * 0.72', 'P * 0.72', '160', 'matAlvenaria', { quando: 'chapeu' }),
  ],
  corpos: [
    corpo(
      'chamine',
      'Corpo acima da boca (chaminé até a laje)',
      'generico',
      {
        tipo: 'transicao',
        perfilA: { tipo: 'retangulo', largura: 'L', altura: 'P', raioCanto: '30' },
        perfilB: { tipo: 'retangulo', largura: `L * ${FRACAO_CHAMINE}`, altura: `P * ${FRACAO_CHAMINE}`, raioCanto: '20' },
        comprimento: 'A - zt',
      },
      ['L / 2', 'P / 2', 'zt'],
      'matAlvenaria',
    ),
  ],
  restricaoTopo: { parametro: 'restricaoTopo', valorNivel: 'ateCobertura', alturaParametro: 'A', offsetParametro: 'acimaCobertura', offsetPadraoMm: 600 },
  aberturaVertical: { folgaParametro: 'folgaFuro' },
  tipos: [
    { id: 'padrao', nome: 'Churrasqueira 1,20 m', valores: { L: 1200, P: 600, A: 2800, peitoril: 900, alturaBoca: 600 } },
    { id: 'compacta', nome: 'Churrasqueira 0,90 m', valores: { L: 900, P: 550, A: 2800, peitoril: 900, alturaBoca: 550 } },
    { id: 'grande', nome: 'Churrasqueira 1,60 m', valores: { L: 1600, P: 650, A: 3000, peitoril: 900, alturaBoca: 650 } },
  ],
  tipoPadrao: 'padrao',
});

/** Churrasqueiras da Biblioteca base (varanda gourmet). */
export const CHURRASQUEIRAS: Familia[] = [FAMILIA_CHURRASQUEIRA_BANCADA];
