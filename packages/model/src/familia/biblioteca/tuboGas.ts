import type { Familia } from '../tipos.ts';
import { comprimento } from './novosApoio.ts';
import { anelGas, corpoGas, dimensao, familiaGas, ligacaoGas, parametroDe, parametroDn, parametroEspessura, tiposPorDn } from './tuboGasApoio.ts';
import { FAMILIA_GAS_JOELHO45, FAMILIA_GAS_JOELHO90 } from './tuboGasCurvas.ts';
import { FAMILIA_GAS_LUVA, FAMILIA_GAS_REDUCAO, FAMILIA_GAS_TE, FAMILIA_GAS_UNIAO } from './tuboGasConexoes.ts';
import { FAMILIA_GAS_PONTO, FAMILIA_GAS_REGISTRO } from './tuboGasRegistro.ts';

export { FAMILIA_TUBO_GAS_PADRAO } from './tuboGasApoio.ts';

/*
 * Tubulação de gás (ficha M35): o tubo reto, as conexões, o registro e o ponto de gás. Tubo reto = anel De × (De − 2e) de
 * comprimento L, com a ponta A na origem (sai para −Z) e a ponta B em z = L (sai para +Z). Demais peças em `tuboGas*.ts`.
 * Dimensões de mercado marcadas CONFERIR no apoio e na descrição de cada família. Em todas, L, A e P são a caixa nominal do tipo.
 */

export const FAMILIA_TUBO_GAS: Familia = familiaGas({
  id: 'fam_tubo_gas',
  nome: 'Tubo de gás (reto)',
  categoria: 'tubulacao',
  descricao: 'Tubo reto para gás: anel De × (De − 2e) ao longo do comprimento L (mm). Uma ligação em cada ponta, fluxo nos dois sentidos. DN 16 a 32. Valores típicos de mercado (conferir).',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 20),
    parametroDe('DN'),
    parametroEspessura('DN'),
    comprimento('L', 'Comprimento', 1000, 50, 6000, 10),
    dimensao('A', 'Altura (diâmetro externo)'),
    dimensao('P', 'Profundidade (diâmetro externo)'),
  ],
  corpos: [corpoGas('tubo', 'Tubo', 'tubo', { tipo: 'extrusao', perfil: anelGas(), comprimento: 'L' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoGas('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De'), ligacaoGas('b', 'Ponta B', ['0', '0', 'L'], ['0', '0', '1'], 'De')],
  ifc: { classe: 'IFCPIPESEGMENT' },
  tipos: tiposPorDn((dn) => ({ L: 1000, A: dn, P: dn })),
  tipoPadrao: 'dn20',
});

/** Todas as famílias de tubulação de gás (ficha M35): 9 famílias (tubo, 6 conexões, registro e ponto de gás). */
export const TUBULACAO_GAS: Familia[] = [
  FAMILIA_TUBO_GAS,
  FAMILIA_GAS_JOELHO90,
  FAMILIA_GAS_JOELHO45,
  FAMILIA_GAS_TE,
  FAMILIA_GAS_LUVA,
  FAMILIA_GAS_REDUCAO,
  FAMILIA_GAS_UNIAO,
  FAMILIA_GAS_REGISTRO,
  FAMILIA_GAS_PONTO,
];
