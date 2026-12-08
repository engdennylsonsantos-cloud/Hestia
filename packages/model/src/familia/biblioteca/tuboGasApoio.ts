import type { Familia, Parametro, Tipo, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Corpo, FormaCorpo, PapelCorpo, Perfil, Ponto3, QuadroCorpo } from '../tiposCorpo.ts';
import { comprimento, derivado, nova } from './novosApoio.ts';

/*
 * Apoio da tubulação de gás em aço (ficha M35, derivada da F2/ADR 0061). O diâmetro nominal (DN, mm) é o diâmetro EXTERNO do
 * tubo. Espessura de parede e comprimento do encaixe (bolsa) vêm de tabelas por DN que são valores típicos de mercado (conferir),
 * não confirmados em norma nem em catálogo de fabricante. Cada um tem o comentário CONFERIR.
 * Eixos: o tubo reto cresce em +Z local; a ponta A fica na origem e aponta para −Z; a ponta B fica em z = L e aponta para +Z.
 */

export const DNS_GAS = [16, 20, 25, 32] as const;
/** Família padrão de gás (tubo reto). */
export const FAMILIA_TUBO_GAS_PADRAO = 'fam_tubo_gas';
export const MATERIAL_GAS = 'mat_metal';
export const SISTEMA_GAS = 'Gás';

type Tabela = ReadonlyArray<readonly [number, number]>;

/** Expressão `busca(chave, dn1, v1, dn2, v2, ...)` com a tabela de um parâmetro por DN. */
export function buscaDn(chave: string, tabela: Tabela): string {
  return `busca(${chave}, ${tabela.map(([dn, v]) => `${dn}, ${v}`).join(', ')})`;
}

// CONFERIR: valor típico de mercado (conferir)
// Diâmetro externo do tubo de gás igual ao DN (série métrica).
export const TABELA_DE_GAS: Tabela = DNS_GAS.map((dn) => [dn, dn] as const);
// CONFERIR: valor típico de mercado (conferir)
// Espessura de parede por DN, em mm (valores razoáveis, a confirmar no catálogo do fabricante).
export const TABELA_ESPESSURA_GAS: Tabela = [[16, 2.0], [20, 2.25], [25, 2.5], [32, 3.0]];
// CONFERIR: valor típico de mercado (conferir)
// Comprimento do encaixe (bolsa) por DN, em mm.
export const TABELA_ENCAIXE_GAS: Tabela = [[16, 20], [20, 22], [25, 25], [32, 30]];

/** Parâmetro de bitola (escopo `tipo`): enum de DN 16 a 32. */
export function parametroDn(id: string, nome: string, padrao: number): Parametro {
  return { id, nome, tipo: 'enum', escopo: 'tipo', padrao, grupo: 'Bitola', opcoes: DNS_GAS.map((dn) => ({ valor: dn, rotulo: `DN ${dn}` })) };
}

/** Diâmetro externo (mm) pela tabela de `dn`. */
export function parametroDe(dn: string, id = 'De', nome = 'Diâmetro externo'): Parametro {
  return derivado(id, nome, buscaDn(dn, TABELA_DE_GAS));
}

/** Espessura da parede `e` (mm) pela tabela de `dn`. CONFERIR. */
export function parametroEspessura(dn: string): Parametro {
  return derivado('e', 'Espessura da parede', buscaDn(dn, TABELA_ESPESSURA_GAS));
}

/** Comprimento do encaixe `Lf` (mm) pela tabela de `dn`. CONFERIR. */
export function parametroEncaixe(dn: string): Parametro {
  return derivado('Lf', 'Comprimento do encaixe', buscaDn(dn, TABELA_ENCAIXE_GAS));
}

/**
 * Dimensão de caixa L, A ou P (comprimento de instância, obrigatória na família). Os valores NOMINAIS vêm de cada tipo (por DN);
 * a fórmula não serve aqui, porque a validação exige escopo de instância para essas três.
 */
export function dimensao(id: 'L' | 'A' | 'P', nome: string): Parametro {
  return comprimento(id, nome, 100, 1, 6000, 1);
}

/** Encaixe (mm) do DN pela tabela (CONFERIR). */
export function encaixeDe(dn: number): number {
  return TABELA_ENCAIXE_GAS.find(([d]) => d === dn)?.[1] ?? 0;
}

/** Arredonda a 0,1 mm (dimensões nominais de tipo). */
export const mm = (x: number): number => Math.round(x * 10) / 10;

/** Tipos por bitola: um por DN. `extras` dá os valores de cada tipo (dimensões nominais de caixa) a partir do DN. */
export function tiposPorDn(extras: (dn: number) => Record<string, Valor> = () => ({})): Tipo[] {
  return DNS_GAS.map((dn) => ({ id: `dn${dn}`, nome: `DN ${dn}`, valores: { DN: dn, ...extras(dn) } }));
}

/** Ligação de gás: redonda, fluxo nos dois sentidos, sai pela direção dada. */
export function ligacaoGas(id: string, nome: string, posicao: Ponto3, direcao: Ponto3, diametro: string): Ligacao {
  return { id, nome, dominio: 'gas', sistema: SISTEMA_GAS, secao: 'redonda', posicao, direcao, diametro, fluxo: 'ambos' };
}

/** Anel De × (De − 2e) de parede de tubo de gás. */
export function anelGas(): Perfil {
  return { tipo: 'anel', diametroExterno: 'De', diametroInterno: 'De - 2 * e' };
}

/** Corpo de gás com o material do projeto. */
export function corpoGas(id: string, nome: string, papel: PapelCorpo, forma: FormaCorpo, quadro: QuadroCorpo): Corpo {
  return { id, nome, papel, forma, quadro, material: MATERIAL_GAS };
}

export interface DadosGas {
  id: string;
  nome: string;
  categoria: 'tubulacao' | 'conexao_tubo';
  descricao: string;
  parametros: Parametro[];
  corpos: Corpo[];
  ligacoes: Ligacao[];
  ifc: NonNullable<Familia['ifc']>;
  tipos: Tipo[];
  tipoPadrao: string;
}

/** Família de gás: cabeçalho de hidrossanitário, sem peças de marcenaria nem conectores de móvel. */
export function familiaGas(d: DadosGas): Familia {
  const base = nova({
    id: d.id,
    nome: d.nome,
    categoria: d.categoria,
    disciplina: 'hidrossanitario',
    descricao: d.descricao,
    parametros: d.parametros,
    pecas: [],
    conectores: [],
    tipos: d.tipos,
    tipoPadrao: d.tipoPadrao,
  });
  return { ...base, corpos: d.corpos, ligacoes: d.ligacoes, ifc: d.ifc };
}
