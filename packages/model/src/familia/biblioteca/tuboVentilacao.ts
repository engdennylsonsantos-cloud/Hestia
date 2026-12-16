import type { Familia } from '../tipos.ts';
import { comprimento } from './novosApoio.ts';
import { anelVentilacao, corpoVentilacao, dimensao, familiaVentilacao, ligacaoVentilacao, parametroDe, parametroDn, parametroEspessura, tiposPorDn } from './tuboVentilacaoApoio.ts';
import { FAMILIA_VENT_CURVA45, FAMILIA_VENT_CURVA90 } from './tuboVentilacaoCurvas.ts';
import { FAMILIA_VENT_ADAPTADOR_ESGOTO, FAMILIA_VENT_TERMINAL } from './tuboVentilacaoTerminal.ts';
import { FAMILIA_VENT_JUNCAO45, FAMILIA_VENT_LUVA, FAMILIA_VENT_REDUCAO, FAMILIA_VENT_TAMPAO, FAMILIA_VENT_TE } from './tuboVentilacaoConexoes.ts';

export { FAMILIA_TUBO_VENTILACAO_PADRAO } from './tuboVentilacaoApoio.ts';

/*
 * Tubulação de ventilação do esgoto em PVC (ficha M32): o tubo reto e as conexões. Tubo reto = anel De × (De − 2e) de
 * comprimento L, com a ponta A na origem (sai para −Z) e a ponta B em z = L (sai para +Z). Conexões em
 * `tuboVentilacaoCurvas.ts` e `tuboVentilacaoConexoes.ts`; o terminal e o adaptador esgoto–ventilação em
 * `tuboVentilacaoTerminal.ts`. Dimensões de catálogo marcadas CONFERIR no apoio. Em todas, L, A e P são a caixa nominal do
 * tipo (valor por DN).
 */

export const FAMILIA_TUBO_VENTILACAO: Familia = familiaVentilacao({
  id: 'fam_tubo_vent',
  nome: 'Tubo de ventilação do esgoto PVC (reto)',
  categoria: 'tubulacao',
  descricao: 'Tubo reto de PVC para ventilação do esgoto: anel De × (De − 2e) ao longo do comprimento L (mm). Uma ligação em cada ponta, fluxo nos dois sentidos. DN 40 a 100.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 50),
    parametroDe('DN'),
    parametroEspessura('DN'),
    comprimento('L', 'Comprimento', 1000, 50, 6000, 10),
    dimensao('A', 'Altura (diâmetro externo)'),
    dimensao('P', 'Profundidade (diâmetro externo)'),
  ],
  corpos: [corpoVentilacao('tubo', 'Tubo', 'tubo', { tipo: 'extrusao', perfil: anelVentilacao(), comprimento: 'L' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoVentilacao('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De'), ligacaoVentilacao('b', 'Ponta B', ['0', '0', 'L'], ['0', '0', '1'], 'De')],
  ifc: { classe: 'IFCPIPESEGMENT' },
  tipos: tiposPorDn((dn) => ({ L: 1000, A: dn, P: dn })),
  tipoPadrao: 'dn50',
});

/** Todas as famílias de ventilação do esgoto (ficha M32): as 8 clonadas na ordem da F1 mais o terminal e o adaptador. */
export const TUBULACAO_VENTILACAO: Familia[] = [
  FAMILIA_TUBO_VENTILACAO,
  FAMILIA_VENT_CURVA90,
  FAMILIA_VENT_CURVA45,
  FAMILIA_VENT_TE,
  FAMILIA_VENT_JUNCAO45,
  FAMILIA_VENT_LUVA,
  FAMILIA_VENT_REDUCAO,
  FAMILIA_VENT_TAMPAO,
  FAMILIA_VENT_TERMINAL,
  FAMILIA_VENT_ADAPTADOR_ESGOTO,
];
