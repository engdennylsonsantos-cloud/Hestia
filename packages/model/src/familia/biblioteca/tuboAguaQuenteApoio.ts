import type { Familia, Parametro, Tipo, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Corpo, FormaCorpo, PapelCorpo, Perfil, Ponto3, QuadroCorpo } from '../tiposCorpo.ts';
import { comprimento, derivado, nova } from './novosApoio.ts';

/*
 * Apoio da tubulação de água quente em CPVC (ficha M34, derivada da F2/ADR 0061). O diâmetro nominal (DN, mm) é o diâmetro
 * EXTERNO do tubo. Espessura de parede e comprimento do encaixe (bolsa) vêm de tabelas por DN que são valores típicos de
 * mercado (conferir), não confirmados em norma nem em catálogo de fabricante. Cada um tem o comentário CONFERIR.
 * Eixos: o tubo reto cresce em +Z local; a ponta A fica na origem e aponta para −Z; a ponta B fica em z = L e aponta para +Z.
 */

export const DNS_AGUA_QUENTE = [15, 22, 28, 35, 42, 54] as const;
/** Família padrão de água quente (tubo reto). */
export const FAMILIA_TUBO_AGUA_QUENTE_PADRAO = 'fam_tubo_aq';
export const MATERIAL_AGUA_QUENTE = 'mat_pvc';
export const SISTEMA_AGUA_QUENTE = 'Água quente';

type Tabela = ReadonlyArray<readonly [number, number]>;

/** Expressão `busca(chave, dn1, v1, dn2, v2, ...)` com a tabela de um parâmetro por DN. */
export function buscaDn(chave: string, tabela: Tabela): string {
  return `busca(${chave}, ${tabela.map(([dn, v]) => `${dn}, ${v}`).join(', ')})`;
}

// CONFERIR: valor típico de mercado (conferir)
// Diâmetro externo do tubo de água quente igual ao DN (série métrica).
export const TABELA_DE_AQ: Tabela = DNS_AGUA_QUENTE.map((dn) => [dn, dn] as const);
// CONFERIR: valor típico de mercado (conferir)
// Espessura de parede por DN, em mm (valores razoáveis, a confirmar no catálogo do fabricante).
export const TABELA_ESPESSURA_AQ: Tabela = [[15, 1.6], [22, 2.0], [28, 2.6], [35, 3.2], [42, 3.9], [54, 5.0]];
// CONFERIR: valor típico de mercado (conferir)
// Comprimento do encaixe (bolsa) por DN, em mm.
export const TABELA_ENCAIXE_AQ: Tabela = [[15, 11], [22, 15], [28, 18], [35, 22], [42, 26], [54, 32]];

/** Parâmetro de bitola (escopo `tipo`): enum de DN 15 a 54. */
export function parametroDn(id: string, nome: string, padrao: number): Parametro {
  return { id, nome, tipo: 'enum', escopo: 'tipo', padrao, grupo: 'Bitola', opcoes: DNS_AGUA_QUENTE.map((dn) => ({ valor: dn, rotulo: `DN ${dn}` })) };
}

/** Diâmetro externo (mm) pela tabela de `dn`. */
export function parametroDe(dn: string, id = 'De', nome = 'Diâmetro externo'): Parametro {
  return derivado(id, nome, buscaDn(dn, TABELA_DE_AQ));
}

/** Espessura da parede `e` (mm) pela tabela de `dn`. CONFERIR. */
export function parametroEspessura(dn: string): Parametro {
  return derivado('e', 'Espessura da parede', buscaDn(dn, TABELA_ESPESSURA_AQ));
}

/** Comprimento do encaixe `Lf` (mm) pela tabela de `dn`. CONFERIR. */
export function parametroEncaixe(dn: string): Parametro {
  return derivado('Lf', 'Comprimento do encaixe', buscaDn(dn, TABELA_ENCAIXE_AQ));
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
  return TABELA_ENCAIXE_AQ.find(([d]) => d === dn)?.[1] ?? 0;
}

/** Arredonda a 0,1 mm (dimensões nominais de tipo). */
export const mm = (x: number): number => Math.round(x * 10) / 10;

/** Tipos por bitola: um por DN. `extras` dá os valores de cada tipo (dimensões nominais de caixa) a partir do DN. */
export function tiposPorDn(extras: (dn: number) => Record<string, Valor> = () => ({})): Tipo[] {
  return DNS_AGUA_QUENTE.map((dn) => ({ id: `dn${dn}`, nome: `DN ${dn}`, valores: { DN: dn, ...extras(dn) } }));
}

/** Ligação de água quente: redonda, fluxo nos dois sentidos, sai pela direção dada. */
export function ligacaoAguaQuente(id: string, nome: string, posicao: Ponto3, direcao: Ponto3, diametro: string): Ligacao {
  return { id, nome, dominio: 'agua_quente', sistema: SISTEMA_AGUA_QUENTE, secao: 'redonda', posicao, direcao, diametro, fluxo: 'ambos' };
}

/** Anel De × (De − 2e) de parede de CPVC. */
export function anelAguaQuente(): Perfil {
  return { tipo: 'anel', diametroExterno: 'De', diametroInterno: 'De - 2 * e' };
}

/** Corpo de CPVC de água quente com o material do projeto. */
export function corpoAguaQuente(id: string, nome: string, papel: PapelCorpo, forma: FormaCorpo, quadro: QuadroCorpo): Corpo {
  return { id, nome, papel, forma, quadro, material: MATERIAL_AGUA_QUENTE };
}

export interface DadosAguaQuente {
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

/** Família de água quente: cabeçalho de hidrossanitário, sem peças de marcenaria nem conectores de móvel. */
export function familiaAguaQuente(d: DadosAguaQuente): Familia {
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
