import type { Familia, Parametro } from '../tipos.ts';
import { derivado } from './novosApoio.ts';
import { corpoGas, dimensao, encaixeDe, familiaGas, ligacaoGas, mm, parametroDe, parametroDn, parametroEncaixe, parametroEspessura, tiposPorDn } from './tuboGasApoio.ts';

/*
 * Registro e ponto de gás (ficha M35). O registro tem corpo cilíndrico de diâmetro Dc = 1,6 De, com eixo em X: as pontas são as
 * de DN (ligações A em −X e B em +X, saindo para fora). Haste vertical (+Z) de diâmetro 0,5 De e volante em alavanca no topo.
 * Maciço na v1. Caixa nominal: L no eixo X, A no eixo Z (topo do volante), P no eixo Y. Dimensões de volante e haste são
 * CONFERIR (catálogo). O ponto de gás é o cap: um cilindro curto no fim da prumada, com UMA ligação, para o aparelho.
 */

const DISTANCIA_EIXO_PONTA = derivado('Ce', 'Distância eixo-ponta', 'De / 2 + Lf');
const DIAMETRO_CORPO = derivado('Dc', 'Diâmetro do corpo', 'De * 1.6');
const ALTURA_HASTE = derivado('Hh', 'Altura da haste acima do eixo', 'De');
const ESPESSURA_VOLANTE = derivado('Hv', 'Espessura do volante', 'De * 0.3');
const DIAMETRO_VOLANTE = derivado('Dv', 'Diâmetro do volante', 'De * 1.8');
const ALTURA_PONTO = derivado('Hp', 'Altura do cap', 'Lf + 20');

/** Parâmetros comuns ao registro (bitola, pontas, corpo, haste e volante). */
function parametrosRegistro(): Parametro[] {
  return [
    parametroDn('DN', 'Diâmetro nominal (DN)', 20),
    parametroDe('DN'),
    parametroEspessura('DN'),
    parametroEncaixe('DN'),
    DISTANCIA_EIXO_PONTA,
    DIAMETRO_CORPO,
    ALTURA_HASTE,
    ESPESSURA_VOLANTE,
    DIAMETRO_VOLANTE,
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ];
}

/** Corpo cilíndrico de eixo X entre as duas pontas, e a haste vertical até o eixo do volante. */
const corpoRegistro = () => [
  corpoGas('corpo', 'Corpo do registro', 'conexao', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'Dc' }, comprimento: '2 * Ce' }, { origem: ['0 - Ce', '0', '0'], rotacao: ['0', '90', '0'] }),
  corpoGas('haste', 'Haste', 'conexao', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'De * 0.5' }, comprimento: 'Dc / 2 + Hh' }, { origem: ['0', '0', '0'] }),
];

/** Ligações nas duas pontas de DN, saindo do corpo em −X e +X. */
const ligacoesRegistro = () => [
  ligacaoGas('a', 'Ponta A', ['0 - Ce', '0', '0'], ['-1', '0', '0'], 'De'),
  ligacaoGas('b', 'Ponta B', ['Ce', '0', '0'], ['1', '0', '0'], 'De'),
];

/** Caixa nominal por DN: comprimento dn + 2 Lf, altura 2,1 dn (topo do volante), profundidade `prof` × dn. */
const caixaRegistro = (prof: number) => (dn: number): Record<string, number> => ({
  L: mm(dn + 2 * encaixeDe(dn)),
  A: mm(2.1 * dn),
  P: mm(prof * dn),
});

export const FAMILIA_GAS_REGISTRO: Familia = familiaGas({
  id: 'fam_gas_registro',
  nome: 'Registro de gás',
  categoria: 'conexao_tubo',
  descricao: 'Registro de gás: corpo cilíndrico com duas pontas de DN (A e B), haste e volante em alavanca no topo. Maciço na v1. Valores típicos de mercado (conferir).',
  parametros: parametrosRegistro(),
  corpos: [
    ...corpoRegistro(),
    // CONFERIR: alavanca de catálogo; aqui uma placa retangular de Dv × 0,4 De sobre a haste.
    corpoGas(
      'volante',
      'Alavanca',
      'conexao',
      { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: 'Dv', altura: 'De * 0.4' }, comprimento: 'Hv' },
      { origem: ['0', '0', 'Dc / 2 + Hh'] },
    ),
  ],
  ligacoes: ligacoesRegistro(),
  ifc: { classe: 'IFCPIPEFITTING' },
  tipos: tiposPorDn(caixaRegistro(1.6)),
  tipoPadrao: 'dn20',
});

export const FAMILIA_GAS_PONTO: Familia = familiaGas({
  id: 'fam_gas_ponto',
  nome: 'Ponto de gás (cap)',
  categoria: 'conexao_tubo',
  descricao: 'Ponto de gás: cap cilíndrico no fim da prumada, de diâmetro 1,5 De e altura Hp, com uma única ligação para o aparelho. Valores típicos de mercado (conferir).',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 20),
    parametroDe('DN'),
    parametroEspessura('DN'),
    parametroEncaixe('DN'),
    ALTURA_PONTO,
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ],
  corpos: [corpoGas('cap', 'Cap do ponto', 'tampa', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'De * 1.5' }, comprimento: 'Hp' }, { origem: ['0', '0', '0'] })],
  ligacoes: [ligacaoGas('a', 'Ponta do aparelho', ['0', '0', '0'], ['0', '0', '-1'], 'De')],
  ifc: { classe: 'IFCPIPEFITTING' },
  tipos: tiposPorDn((dn) => ({ L: mm(1.5 * dn), A: mm(encaixeDe(dn) + 20), P: mm(1.5 * dn) })),
  tipoPadrao: 'dn20',
});
