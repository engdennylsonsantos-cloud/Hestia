import type { Familia, Parametro, Tipo, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Corpo, FormaCorpo, PapelCorpo, Perfil, Ponto3, QuadroCorpo } from '../tiposCorpo.ts';
import { comprimento, derivado, nova } from './novosApoio.ts';

/*
 * Apoio da tubulação de incêndio em aço (ficha M36, derivada da F2/ADR 0061). O diâmetro nominal (DN, mm) é o diâmetro EXTERNO
 * do tubo. Espessura de parede e comprimento do encaixe (bolsa) vêm de tabelas por DN que são valores típicos de mercado
 * (conferir), não confirmados em norma nem em catálogo de fabricante. Cada um tem o comentário CONFERIR.
 * Eixos: o tubo reto cresce em +Z local; a ponta A fica na origem e aponta para −Z; a ponta B fica em z = L e aponta para +Z.
 */

export const DNS_INCENDIO = [25, 32, 40, 50, 65, 75, 100] as const;
/** Família padrão de incêndio (tubo reto). */
export const FAMILIA_TUBO_INCENDIO_PADRAO = 'fam_tubo_inc';
export const MATERIAL_INCENDIO = 'mat_metal';
export const SISTEMA_INCENDIO = 'Incêndio';

type Tabela = ReadonlyArray<readonly [number, number]>;

/** Expressão `busca(chave, dn1, v1, dn2, v2, ...)` com a tabela de um parâmetro por DN. */
export function buscaDn(chave: string, tabela: Tabela): string {
  return `busca(${chave}, ${tabela.map(([dn, v]) => `${dn}, ${v}`).join(', ')})`;
}

// CONFERIR: valor típico de mercado (conferir)
// Diâmetro externo do tubo de incêndio igual ao DN (série métrica).
export const TABELA_DE_INCENDIO: Tabela = DNS_INCENDIO.map((dn) => [dn, dn] as const);
// CONFERIR: valor típico de mercado (conferir)
// Espessura de parede por DN, em mm (valores razoáveis, a confirmar no catálogo do fabricante).
export const TABELA_ESPESSURA_INCENDIO: Tabela = [[25, 3.4], [32, 3.6], [40, 3.7], [50, 3.9], [65, 5.2], [75, 5.5], [100, 6.0]];
// CONFERIR: valor típico de mercado (conferir)
// Comprimento do encaixe (bolsa) por DN, em mm.
export const TABELA_ENCAIXE_INCENDIO: Tabela = [[25, 17], [32, 19], [40, 19], [50, 22], [65, 27], [75, 30], [100, 35]];

/** Parâmetro de bitola (escopo `tipo`): enum de DN 25 a 100. */
export function parametroDn(id: string, nome: string, padrao: number): Parametro {
  return { id, nome, tipo: 'enum', escopo: 'tipo', padrao, grupo: 'Bitola', opcoes: DNS_INCENDIO.map((dn) => ({ valor: dn, rotulo: `DN ${dn}` })) };
}

/** Diâmetro externo (mm) pela tabela de `dn`. */
export function parametroDe(dn: string, id = 'De', nome = 'Diâmetro externo'): Parametro {
  return derivado(id, nome, buscaDn(dn, TABELA_DE_INCENDIO));
}

/** Espessura da parede `e` (mm) pela tabela de `dn`. CONFERIR. */
export function parametroEspessura(dn: string): Parametro {
  return derivado('e', 'Espessura da parede', buscaDn(dn, TABELA_ESPESSURA_INCENDIO));
}

/** Comprimento do encaixe `Lf` (mm) pela tabela de `dn`. CONFERIR. */
export function parametroEncaixe(dn: string): Parametro {
  return derivado('Lf', 'Comprimento do encaixe', buscaDn(dn, TABELA_ENCAIXE_INCENDIO));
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
  return TABELA_ENCAIXE_INCENDIO.find(([d]) => d === dn)?.[1] ?? 0;
}

/** Arredonda a 0,1 mm (dimensões nominais de tipo). */
export const mm = (x: number): number => Math.round(x * 10) / 10;

/** Tipos por bitola: um por DN. `extras` dá os valores de cada tipo (dimensões nominais de caixa) a partir do DN. */
export function tiposPorDn(extras: (dn: number) => Record<string, Valor> = () => ({})): Tipo[] {
  return DNS_INCENDIO.map((dn) => ({ id: `dn${dn}`, nome: `DN ${dn}`, valores: { DN: dn, ...extras(dn) } }));
}

/** Ligação de incêndio: redonda, fluxo nos dois sentidos, sai pela direção dada. */
export function ligacaoIncendio(id: string, nome: string, posicao: Ponto3, direcao: Ponto3, diametro: string): Ligacao {
  return { id, nome, dominio: 'incendio', sistema: SISTEMA_INCENDIO, secao: 'redonda', posicao, direcao, diametro, fluxo: 'ambos' };
}

/** Anel De × (De − 2e) de parede do tubo de incêndio. */
export function anelIncendio(): Perfil {
  return { tipo: 'anel', diametroExterno: 'De', diametroInterno: 'De - 2 * e' };
}

/** Corpo de incêndio com o material do projeto. */
export function corpoIncendio(id: string, nome: string, papel: PapelCorpo, forma: FormaCorpo, quadro: QuadroCorpo): Corpo {
  return { id, nome, papel, forma, quadro, material: MATERIAL_INCENDIO };
}

export interface DadosIncendio {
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

/** Família de incêndio: cabeçalho de hidrossanitário, sem peças de marcenaria nem conectores de móvel. */
export function familiaIncendio(d: DadosIncendio): Familia {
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
