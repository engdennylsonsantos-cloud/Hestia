import type { Familia } from '../tipos.ts';
import { comprimento } from './novosApoio.ts';
import { anelPluvial, corpoPluvial, dimensao, familiaPluvial, ligacaoPluvial, parametroDe, parametroDn, parametroEspessura, tiposPorDn } from './tuboPluvialApoio.ts';
import { FAMILIA_PLUVIAL_CURVA45, FAMILIA_PLUVIAL_CURVA90 } from './tuboPluvialCurvas.ts';
import { FAMILIA_PLUVIAL_JUNCAO45, FAMILIA_PLUVIAL_LUVA, FAMILIA_PLUVIAL_REDUCAO, FAMILIA_PLUVIAL_TAMPAO, FAMILIA_PLUVIAL_TE } from './tuboPluvialConexoes.ts';
import { FAMILIA_PLUVIAL_CAIXA_AREIA, FAMILIA_PLUVIAL_RALO } from './tuboPluvialExtras.ts';

export { FAMILIA_TUBO_PLUVIAL_PADRAO } from './tuboPluvialApoio.ts';

/*
 * Tubulação de águas pluviais em PVC (ficha M33): o tubo reto, as conexões, a caixa de areia e o ralo. Tubo reto = anel
 * De × (De − 2e) de comprimento L, com a ponta A na origem (sai para −Z) e a ponta B em z = L (sai para +Z). Conexões em
 * `tuboPluvialCurvas.ts` e `tuboPluvialConexoes.ts`; a caixa de areia e o ralo em `tuboPluvialExtras.ts`. Dimensões de catálogo
 * marcadas CONFERIR no apoio. Em todas, L, A e P são a caixa nominal do tipo (valor por DN).
 */

export const FAMILIA_TUBO_PLUVIAL: Familia = familiaPluvial({
  id: 'fam_tubo_pluvial',
  nome: 'Tubo de águas pluviais PVC (reto)',
  categoria: 'tubulacao',
  descricao: 'Tubo reto de PVC para águas pluviais: anel De × (De − 2e) ao longo do comprimento L (mm). Uma ligação em cada ponta, fluxo nos dois sentidos. DN 50 a 150.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 100),
    parametroDe('DN'),
    parametroEspessura('DN'),
    comprimento('L', 'Comprimento', 1000, 50, 6000, 10),
    dimensao('A', 'Altura (diâmetro externo)'),
    dimensao('P', 'Profundidade (diâmetro externo)'),
  ],
  corpos: [corpoPluvial('tubo', 'Tubo', 'tubo', { tipo: 'extrusao', perfil: anelPluvial(), comprimento: 'L' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoPluvial('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De'), ligacaoPluvial('b', 'Ponta B', ['0', '0', 'L'], ['0', '0', '1'], 'De')],
  ifc: { classe: 'IFCPIPESEGMENT' },
  tipos: tiposPorDn((dn) => ({ L: 1000, A: dn, P: dn })),
  tipoPadrao: 'dn100',
});

/** Todas as famílias de águas pluviais (ficha M33): as 8 clonadas na ordem da F1 mais a caixa de areia e o ralo. */
export const TUBULACAO_PLUVIAL: Familia[] = [
  FAMILIA_TUBO_PLUVIAL,
  FAMILIA_PLUVIAL_CURVA90,
  FAMILIA_PLUVIAL_CURVA45,
  FAMILIA_PLUVIAL_TE,
  FAMILIA_PLUVIAL_JUNCAO45,
  FAMILIA_PLUVIAL_LUVA,
  FAMILIA_PLUVIAL_REDUCAO,
  FAMILIA_PLUVIAL_TAMPAO,
  FAMILIA_PLUVIAL_CAIXA_AREIA,
  FAMILIA_PLUVIAL_RALO,
];
