import type { Familia } from '../tipos.ts';
import { corpo } from './mepCorposComum.ts';
import { bloco, comprimento, derivado, material, nova } from './novosApoio.ts';

/*
 * Churrasqueira de bancada para a varanda gourmet (alto padrão). De baixo para cima: rodapé recuado; corpo revestido em pedra
 * clara, com frentes de madeira (porta de lenha e duas gavetas); tampo de granito com boca rebaixada (quatro faixas emolduram a
 * abertura); braseiro e grelha dentro da boca; coifa de inox em tronco de pirâmide (transição de seção) e chaminé fina até o
 * teto. Sem ligações: a churrasqueira é a carvão ou lenha. A FRENTE fica em y = 0 (as frentes ocupam de y = 0 a y = 18).
 * Medidas em mm; valor típico de mercado (conferir).
 */

const FRENTE = 18;
const RECUO_RODAPE = 40;
const ALTURA_RODAPE = 60;
const ESP_TAMPO = 30;
const ALTURA_BRASEIRO = 22;
const TETO = 2600;

export const FAMILIA_CHURRASQUEIRA_BANCADA: Familia = nova({
  id: 'fam_churrasqueira_bancada',
  nome: 'Churrasqueira de bancada com coifa',
  categoria: 'equipamento',
  disciplina: 'arquitetura',
  descricao:
    'Churrasqueira de bancada para varanda gourmet: corpo revestido em pedra clara, tampo de granito com boca rebaixada, braseiro e grelha, gavetas e porta de lenha, e coifa de inox com chaminé até o teto. A frente fica em y = 0.',
  parametros: [
    comprimento('L', 'Largura', 1200, 900, 1800, 10),
    comprimento('P', 'Profundidade', 600, 500, 800, 10),
    comprimento('A', 'Altura da bancada', 900, 850, 1000, 10),
    comprimento('hFolga', 'Distância da bancada à base da coifa', 600, 500, 800, 10),
    comprimento('hCoifa', 'Altura do corpo da coifa', 400, 300, 550, 10),
    derivado('hGav', 'Altura de cada gaveta', `(A - ${ESP_TAMPO + ALTURA_RODAPE + 10}) / 2`),
    derivado('hCh', 'Altura da chaminé', `max(300, ${TETO} - A - hFolga - hCoifa)`),
    material('matAlvenaria', 'Revestimento da alvenaria', 'comp_calacatta'),
    material('matTampo', 'Tampo de granito', 'comp_preto_sg'),
    material('matBraseiro', 'Braseiro e grelha', 'comp_aco_preto_fosco'),
    material('matCoifa', 'Coifa e chaminé', 'comp_inox_escovado'),
    material('matPorta', 'Porta de lenha', 'comp_carvalho'),
    material('matGaveta', 'Gavetas', 'comp_carvalho'),
    material('matPuxador', 'Puxadores', 'comp_inox_escovado'),
  ],
  pecas: [
    bloco('rodape', 'Rodapé recuado', '0', `${FRENTE + RECUO_RODAPE}`, '0', 'L', `P - ${FRENTE + RECUO_RODAPE}`, `${ALTURA_RODAPE}`, 'matAlvenaria'),
    bloco('alvenaria', 'Alvenaria revestida', '0', `${FRENTE}`, `${ALTURA_RODAPE}`, 'L', `P - ${FRENTE}`, `A - ${ESP_TAMPO + ALTURA_RODAPE}`, 'matAlvenaria'),
    bloco('portaLenha', 'Porta de lenha', '0.04 * L', '0', `${ALTURA_RODAPE}`, '0.4 * L', `${FRENTE}`, `A - ${ESP_TAMPO + ALTURA_RODAPE}`, 'matPorta'),
    bloco('gaveta', 'Gaveta', '0.48 * L', '0', `${ALTURA_RODAPE} + (i - 1) * (hGav + 10)`, '0.48 * L', `${FRENTE}`, 'hGav', 'matGaveta', { repetir: '2' }),
    bloco('puxador', 'Puxador de gaveta', '0.62 * L', '-15', `${ALTURA_RODAPE} + (i - 1) * (hGav + 10) + hGav - 60`, '0.2 * L', '15', '14', 'matPuxador', { repetir: '2' }),
    bloco('tampoFrente', 'Tampo, faixa da frente', '0', '0', `A - ${ESP_TAMPO}`, 'L', '0.2 * P', `${ESP_TAMPO}`, 'matTampo'),
    bloco('tampoFundo', 'Tampo, faixa de trás', '0', '0.8 * P', `A - ${ESP_TAMPO}`, 'L', '0.2 * P', `${ESP_TAMPO}`, 'matTampo'),
    bloco('tampoEsq', 'Tampo, lateral esquerda da boca', '0', '0.2 * P', `A - ${ESP_TAMPO}`, '0.1 * L', '0.6 * P', `${ESP_TAMPO}`, 'matTampo'),
    bloco('tampoDir', 'Tampo, lateral direita da boca', '0.9 * L', '0.2 * P', `A - ${ESP_TAMPO}`, '0.1 * L', '0.6 * P', `${ESP_TAMPO}`, 'matTampo'),
    bloco('braseiro', 'Braseiro', '0.1 * L', '0.2 * P', `A - ${ESP_TAMPO}`, '0.8 * L', '0.6 * P', `${ALTURA_BRASEIRO}`, 'matBraseiro'),
    bloco('grelha', 'Barra da grelha', '0.12 * L', '0.22 * P + (i - 1) * 0.07 * P', 'A - 8', '0.76 * L', '10', '6', 'matBraseiro', { repetir: '9' }),
  ],
  corpos: [
    corpo(
      'coifa',
      'Coifa de inox (tronco de pirâmide)',
      'generico',
      {
        tipo: 'transicao',
        perfilA: { tipo: 'retangulo', largura: 'L * 0.9', altura: 'P * 0.8', raioCanto: '40' },
        perfilB: { tipo: 'retangulo', largura: 'L * 0.55', altura: 'P * 0.45', raioCanto: '30' },
        comprimento: 'hCoifa',
      },
      ['L / 2', 'P / 2', 'A + hFolga'],
      'matCoifa',
    ),
    corpo(
      'chamine',
      'Chaminé da coifa',
      'generico',
      { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: '160', segmentos: '48' }, comprimento: 'hCh' },
      ['L / 2', 'P / 2', 'A + hFolga + hCoifa'],
      'matCoifa',
    ),
  ],
  tipos: [
    { id: 'padrao', nome: 'Churrasqueira 1,20 m', valores: { L: 1200, P: 600, A: 900, hCoifa: 400 } },
    { id: 'compacta', nome: 'Churrasqueira 0,90 m', valores: { L: 900, P: 550, A: 900, hCoifa: 350 } },
    { id: 'grande', nome: 'Churrasqueira 1,60 m', valores: { L: 1600, P: 650, A: 900, hCoifa: 450 } },
  ],
  tipoPadrao: 'padrao',
});

/** Churrasqueiras da Biblioteca base (varanda gourmet). */
export const CHURRASQUEIRAS: Familia[] = [FAMILIA_CHURRASQUEIRA_BANCADA];
