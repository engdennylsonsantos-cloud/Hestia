import type { Familia } from '../tipos.ts';
import { comprimento } from './novosApoio.ts';
import { anelAguaQuente, corpoAguaQuente, dimensao, familiaAguaQuente, ligacaoAguaQuente, parametroDe, parametroDn, parametroEspessura, tiposPorDn } from './tuboAguaQuenteApoio.ts';
import { FAMILIA_AQ_JOELHO45, FAMILIA_AQ_JOELHO90 } from './tuboAguaQuenteCurvas.ts';
import { FAMILIA_AQ_LUVA, FAMILIA_AQ_REDUCAO, FAMILIA_AQ_TE, FAMILIA_AQ_UNIAO } from './tuboAguaQuenteConexoes.ts';
import { FAMILIA_AQ_REGISTRO_GAVETA, FAMILIA_AQ_REGISTRO_PRESSAO } from './tuboAguaQuenteRegistros.ts';

export { FAMILIA_TUBO_AGUA_QUENTE_PADRAO } from './tuboAguaQuenteApoio.ts';

/*
 * Tubulação de água quente em CPVC (ficha M34): o tubo reto, as conexões e os registros. Tubo reto = anel De × (De − 2e) de
 * comprimento L, com a ponta A na origem (sai para −Z) e a ponta B em z = L (sai para +Z). Demais peças em `tuboAguaQuente*.ts`.
 * Dimensões de catálogo marcadas CONFERIR no apoio. Em todas, L, A e P são a caixa nominal do tipo (valor por DN).
 */

export const FAMILIA_TUBO_AGUA_QUENTE: Familia = familiaAguaQuente({
  id: 'fam_tubo_aq',
  nome: 'Tubo de água quente CPVC (reto)',
  categoria: 'tubulacao',
  descricao: 'Tubo reto de CPVC para água quente: anel De × (De − 2e) ao longo do comprimento L (mm). Uma ligação em cada ponta, fluxo nos dois sentidos. DN 15 a 54.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 22),
    parametroDe('DN'),
    parametroEspessura('DN'),
    comprimento('L', 'Comprimento', 1000, 50, 6000, 10),
    dimensao('A', 'Altura (diâmetro externo)'),
    dimensao('P', 'Profundidade (diâmetro externo)'),
  ],
  corpos: [corpoAguaQuente('tubo', 'Tubo', 'tubo', { tipo: 'extrusao', perfil: anelAguaQuente(), comprimento: 'L' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoAguaQuente('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De'), ligacaoAguaQuente('b', 'Ponta B', ['0', '0', 'L'], ['0', '0', '1'], 'De')],
  ifc: { classe: 'IFCPIPESEGMENT' },
  tipos: tiposPorDn((dn) => ({ L: 1000, A: dn, P: dn })),
  tipoPadrao: 'dn22',
});

/** Todas as famílias de tubulação de água quente (ficha M34): 9 famílias, uma por peça da lista da ficha. */
export const TUBULACAO_AGUA_QUENTE: Familia[] = [
  FAMILIA_TUBO_AGUA_QUENTE,
  FAMILIA_AQ_JOELHO90,
  FAMILIA_AQ_JOELHO45,
  FAMILIA_AQ_TE,
  FAMILIA_AQ_LUVA,
  FAMILIA_AQ_REDUCAO,
  FAMILIA_AQ_UNIAO,
  FAMILIA_AQ_REGISTRO_GAVETA,
  FAMILIA_AQ_REGISTRO_PRESSAO,
];
