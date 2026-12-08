import type { Familia } from '../tipos.ts';
import { comprimento } from './novosApoio.ts';
import { anelIncendio, corpoIncendio, dimensao, familiaIncendio, ligacaoIncendio, parametroDe, parametroDn, parametroEspessura, tiposPorDn } from './tuboIncendioApoio.ts';
import { FAMILIA_INC_JOELHO45, FAMILIA_INC_JOELHO90 } from './tuboIncendioCurvas.ts';
import { FAMILIA_INC_LUVA, FAMILIA_INC_REDUCAO, FAMILIA_INC_TE, FAMILIA_INC_UNIAO } from './tuboIncendioConexoes.ts';
import { FAMILIA_INC_REGISTRO_GAVETA } from './tuboIncendioRegistro.ts';

export { FAMILIA_TUBO_INCENDIO_PADRAO } from './tuboIncendioApoio.ts';

/*
 * Tubulação de incêndio (ficha M36): o tubo reto, as conexões e o registro de gaveta. Tubo reto = anel De × (De − 2e) de
 * comprimento L, com a ponta A na origem (sai para −Z) e a ponta B em z = L (sai para +Z). Demais peças em `tuboIncendio*.ts`.
 * Dimensões de mercado marcadas CONFERIR no apoio e na descrição de cada família. Em todas, L, A e P são a caixa nominal do tipo.
 */

export const FAMILIA_TUBO_INCENDIO: Familia = familiaIncendio({
  id: 'fam_tubo_inc',
  nome: 'Tubo de incêndio (reto)',
  categoria: 'tubulacao',
  descricao: 'Tubo reto para rede de incêndio: anel De × (De − 2e) ao longo do comprimento L (mm). Uma ligação em cada ponta, fluxo nos dois sentidos. DN 25 a 100. Valores típicos de mercado (conferir).',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 65),
    parametroDe('DN'),
    parametroEspessura('DN'),
    comprimento('L', 'Comprimento', 1000, 50, 6000, 10),
    dimensao('A', 'Altura (diâmetro externo)'),
    dimensao('P', 'Profundidade (diâmetro externo)'),
  ],
  corpos: [corpoIncendio('tubo', 'Tubo', 'tubo', { tipo: 'extrusao', perfil: anelIncendio(), comprimento: 'L' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoIncendio('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De'), ligacaoIncendio('b', 'Ponta B', ['0', '0', 'L'], ['0', '0', '1'], 'De')],
  ifc: { classe: 'IFCPIPESEGMENT' },
  tipos: tiposPorDn((dn) => ({ L: 1000, A: dn, P: dn })),
  tipoPadrao: 'dn65',
});

/** Todas as famílias de tubulação de incêndio (ficha M36): 8 famílias (tubo, 6 conexões e registro de gaveta). */
export const TUBULACAO_INCENDIO: Familia[] = [
  FAMILIA_TUBO_INCENDIO,
  FAMILIA_INC_JOELHO90,
  FAMILIA_INC_JOELHO45,
  FAMILIA_INC_TE,
  FAMILIA_INC_LUVA,
  FAMILIA_INC_REDUCAO,
  FAMILIA_INC_UNIAO,
  FAMILIA_INC_REGISTRO_GAVETA,
];
