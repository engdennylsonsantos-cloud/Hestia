import type { Familia, Tipo } from '../tipos.ts';
import { derivado } from './novosApoio.ts';
import { anelVentilacao, corpoVentilacao, dimensao, encaixeDe, familiaVentilacao, ligacaoVentilacao, mm, parametroDe, parametroDn, parametroEncaixe, parametroEspessura, tiposPorDn } from './tuboVentilacaoApoio.ts';

/*
 * Conexões de ventilação do esgoto (ficha M32). Tê e junção: o eixo principal vai de −Ce a +Ce em X e o ramal sai da face
 * externa do principal (sem subtração de furo: a união dos corpos só é correta por fora; o furo vem com o CSG, ficha F-CSG).
 * Ce = De/2 + Lf. Luva: anel curto de comprimento Ll = 2 Lf. Redução: transição sólida de círculos, excêntrica (geratriz
 * inferior alinhada), documentada como maciça na v1. Tampão: cilindro maciço de comprimento Lf que fecha a bolsa.
 * L, A e P são a caixa nominal do tipo (valor por DN, calculado com as mesmas tabelas das fórmulas).
 */

const DISTANCIA_EIXO_PONTA = derivado('Ce', 'Distância eixo-ponta', 'De / 2 + Lf');
const COMPRIMENTO_LUVA = derivado('Ll', 'Comprimento da luva', '2 * Lf');

/** Corpo principal de tê e junção: anel de −Ce a +Ce em X (rotação [0, 90, 0] leva +Z para +X). */
const PRINCIPAL_T = corpoVentilacao(
  'principal',
  'Ramal principal',
  'conexao',
  { tipo: 'extrusao', perfil: anelVentilacao(), comprimento: '2 * Ce' },
  { origem: ['0 - Ce', '0', '0'], rotacao: ['0', '90', '0'] },
);

/** Caixa nominal de tê e junção por DN: comprimento 2 Ce, altura De, profundidade Ce (ramal em +Y ou no ângulo de 45°). */
const caixaT = (dn: number): Record<string, number> => {
  const ce = dn / 2 + encaixeDe(dn);
  return { L: mm(2 * ce), A: dn, P: mm(ce) };
};

export const FAMILIA_VENT_TE: Familia = familiaVentilacao({
  id: 'fam_vent_te',
  nome: 'Tê de inspeção de ventilação do esgoto',
  categoria: 'conexao_tubo',
  descricao: 'Tê de inspeção de PVC para ventilação do esgoto: ramal principal em X (pontas A e B) e ramal de inspeção em +Y (ponta C). Ramal começa na face externa do principal.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 50),
    parametroDe('DN'),
    parametroEspessura('DN'),
    parametroEncaixe('DN'),
    DISTANCIA_EIXO_PONTA,
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ],
  corpos: [
    PRINCIPAL_T,
    corpoVentilacao('ramal', 'Ramal de inspeção', 'conexao', { tipo: 'extrusao', perfil: anelVentilacao(), comprimento: 'Lf' }, { origem: ['0', 'De / 2', '0'], rotacao: ['-90', '0', '0'] }),
  ],
  ligacoes: [
    ligacaoVentilacao('a', 'Ponta A', ['0 - Ce', '0', '0'], ['-1', '0', '0'], 'De'),
    ligacaoVentilacao('b', 'Ponta B', ['Ce', '0', '0'], ['1', '0', '0'], 'De'),
    ligacaoVentilacao('c', 'Inspeção C', ['0', 'Ce', '0'], ['0', '1', '0'], 'De'),
  ],
  ifc: { classe: 'IFCPIPEFITTING', tipoPredefinido: 'JUNCTION' },
  tipos: tiposPorDn(caixaT),
  tipoPadrao: 'dn50',
});

export const FAMILIA_VENT_JUNCAO45: Familia = familiaVentilacao({
  id: 'fam_vent_juncao45',
  nome: 'Junção 45° de ventilação do esgoto',
  categoria: 'conexao_tubo',
  descricao: 'Junção de 45° de PVC para ventilação do esgoto: principal em X (pontas A e B) e ramal de 45° para +X/+Y (ponta C). Ramal começa na face externa do principal.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 50),
    parametroDe('DN'),
    parametroEspessura('DN'),
    parametroEncaixe('DN'),
    DISTANCIA_EIXO_PONTA,
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ],
  corpos: [
    PRINCIPAL_T,
    // Origem sobre a face externa do principal, no ramal de 45° (distância ao eixo De / (2 sen 45) = De/√2; cot 45° = 1).
    corpoVentilacao(
      'ramal',
      'Ramal 45°',
      'conexao',
      { tipo: 'extrusao', perfil: anelVentilacao(), comprimento: 'Ce - De / (2 * sin(45))' },
      { origem: ['De / 2', 'De / 2', '0'], rotacao: ['0', '90', '45'] },
    ),
  ],
  ligacoes: [
    ligacaoVentilacao('a', 'Ponta A', ['0 - Ce', '0', '0'], ['-1', '0', '0'], 'De'),
    ligacaoVentilacao('b', 'Ponta B', ['Ce', '0', '0'], ['1', '0', '0'], 'De'),
    ligacaoVentilacao('c', 'Ramal C', ['Ce * cos(45)', 'Ce * sin(45)', '0'], ['cos(45)', 'sin(45)', '0'], 'De'),
  ],
  ifc: { classe: 'IFCPIPEFITTING', tipoPredefinido: 'JUNCTION' },
  tipos: tiposPorDn(caixaT),
  tipoPadrao: 'dn50',
});

export const FAMILIA_VENT_LUVA: Familia = familiaVentilacao({
  id: 'fam_vent_luva',
  nome: 'Luva de ventilação do esgoto',
  categoria: 'conexao_tubo',
  descricao: 'Luva de união de PVC para ventilação do esgoto: anel curto De × (De − 2e) de comprimento Ll = 2 Lf, com as duas pontas do mesmo DN.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 50),
    parametroDe('DN'),
    parametroEspessura('DN'),
    parametroEncaixe('DN'),
    COMPRIMENTO_LUVA,
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ],
  corpos: [corpoVentilacao('luva', 'Luva', 'conexao', { tipo: 'extrusao', perfil: anelVentilacao(), comprimento: 'Ll' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoVentilacao('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De'), ligacaoVentilacao('b', 'Ponta B', ['0', '0', 'Ll'], ['0', '0', '1'], 'De')],
  ifc: { classe: 'IFCPIPEFITTING', tipoPredefinido: 'CONNECTOR' },
  tipos: tiposPorDn((dn) => ({ L: dn, A: mm(2 * encaixeDe(dn)), P: dn })),
  tipoPadrao: 'dn50',
});

/** Tipo de redução: DN maior e DN menor; a caixa é De (maior) × Lr = De × De (maior). */
const tipoReducao = (dn: number, dn2: number): Tipo => ({ id: `r${dn}_${dn2}`, nome: `Redução DN ${dn} × ${dn2}`, valores: { DN: dn, DN2: dn2, L: dn, A: dn, P: dn } });

export const FAMILIA_VENT_REDUCAO: Familia = familiaVentilacao({
  id: 'fam_vent_reducao',
  nome: 'Redução excêntrica de ventilação do esgoto',
  categoria: 'conexao_tubo',
  descricao: 'Redução excêntrica de PVC para ventilação do esgoto, do DN maior (ponta A) ao DN menor (ponta B), com as geratrizes inferiores alinhadas. Maciça na v1 (transição de círculos), comprimento Lr = De.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal maior (DN)', 100),
    parametroDn('DN2', 'Diâmetro nominal menor (DN2)', 75),
    parametroDe('DN'),
    parametroDe('DN2', 'De2', 'Diâmetro externo menor'),
    derivado('Lr', 'Comprimento da redução', 'De'),
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ],
  corpos: [
    corpoVentilacao(
      'reducao',
      'Redução excêntrica',
      'conexao',
      { tipo: 'transicao', perfilA: { tipo: 'circulo', diametro: 'De' }, perfilB: { tipo: 'circulo', diametro: 'De2' }, comprimento: 'Lr', desvio: ['0', '(De - De2) / 2'] },
      { origem: ['0', '0', '0'] },
    ),
  ],
  ligacoes: [
    ligacaoVentilacao('a', 'Ponta A (maior)', ['0', '0', '0'], ['0', '0', '-1'], 'De'),
    ligacaoVentilacao('b', 'Ponta B (menor)', ['0', '(De - De2) / 2', 'Lr'], ['0', '0', '1'], 'De2'),
  ],
  ifc: { classe: 'IFCPIPEFITTING', tipoPredefinido: 'TRANSITION' },
  tipos: [tipoReducao(50, 40), tipoReducao(75, 50), tipoReducao(100, 50), tipoReducao(100, 75)],
  tipoPadrao: 'r100_75',
});

export const FAMILIA_VENT_TAMPAO: Familia = familiaVentilacao({
  id: 'fam_vent_tampao',
  nome: 'Tampão de ventilação do esgoto',
  categoria: 'conexao_tubo',
  descricao: 'Tampão de PVC para ventilação do esgoto: cilindro maciço De de comprimento Lf que fecha a bolsa do tubo. Uma ligação (ponta A) na origem.',
  parametros: [parametroDn('DN', 'Diâmetro nominal (DN)', 50), parametroDe('DN'), parametroEncaixe('DN'), dimensao('L', 'Largura'), dimensao('A', 'Altura'), dimensao('P', 'Profundidade')],
  corpos: [corpoVentilacao('tampao', 'Tampão', 'tampa', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'De' }, comprimento: 'Lf' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoVentilacao('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De')],
  ifc: { classe: 'IFCPIPEFITTING' },
  tipos: tiposPorDn((dn) => ({ L: dn, A: encaixeDe(dn), P: dn })),
  tipoPadrao: 'dn50',
});
