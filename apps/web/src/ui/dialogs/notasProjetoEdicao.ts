import { GRUPOS_NOTAS, NOTAS_PADRAO, notaConferida, notaDe, type NotaPadrao, type Project } from '@hestia/model';
import type { AlvoDeComandos } from '../circuitos/circuitosAcoes.ts';

/*
 * Lógica pura da tela "Notas de projeto" (ficha M71): as linhas da tabela (padrão da nota, valor do projeto, conferência), os
 * filtros, a validação do número digitado e as ações em comandos do modelo (`setNotaProjeto`, `resetNotaProjeto`), cada uma em
 * uma transação. Todo valor é "valor típico de mercado (conferir)": a tela só o torna visível e editável; nada é calculado aqui.
 */

export interface LinhaNota {
  chave: string;
  rotulo: string;
  unidade: NotaPadrao['unidade'];
  grupo: string;
  /** Valor da tabela padrão. */
  padrao: number;
  /** Valor em uso: o do projeto quando existe, senão o padrão. */
  valor: number;
  /** O valor do projeto difere do padrão. */
  alterada: boolean;
  conferida: boolean;
  conferidoPor?: string;
  conferidoEm?: string;
}

export interface FiltroNotas {
  texto: string;
  soAlteradas: boolean;
  soNaoConferidas: boolean;
}

export const FILTRO_NOTAS_VAZIO: FiltroNotas = { texto: '', soAlteradas: false, soNaoConferidas: false };

export interface GrupoNotas {
  grupo: string;
  linhas: LinhaNota[];
}

type NotasDoProjeto = Pick<Project, 'notasProjeto'>;

/** Minúsculas e sem acento, para a busca por texto. */
export const normalizarTexto = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Uma linha por nota padrão, na ordem da tabela, já com o valor e a conferência do projeto. */
export function linhaDaNota(p: NotasDoProjeto, n: NotaPadrao): LinhaNota {
  const valor = notaDe(p, n.chave);
  const conf = notaConferida(p, n.chave);
  const linha: LinhaNota = { chave: n.chave, rotulo: n.rotulo, unidade: n.unidade, grupo: n.grupo, padrao: n.valor, valor, alterada: Math.abs(valor - n.valor) > 1e-9, conferida: conf?.conferidoPor !== undefined };
  if (conf?.conferidoPor !== undefined) linha.conferidoPor = conf.conferidoPor;
  if (conf?.conferidoEm !== undefined) linha.conferidoEm = conf.conferidoEm;
  return linha;
}

/** Linhas que passam no filtro: o texto vale para a descrição, a chave e o grupo. */
export function linhasDeNotas(p: NotasDoProjeto, filtro: FiltroNotas = FILTRO_NOTAS_VAZIO): LinhaNota[] {
  const busca = normalizarTexto(filtro.texto);
  return NOTAS_PADRAO.map((n) => linhaDaNota(p, n)).filter((l) => {
    if (filtro.soAlteradas && !l.alterada) return false;
    if (filtro.soNaoConferidas && l.conferida) return false;
    return busca === '' || normalizarTexto(`${l.rotulo} ${l.chave} ${l.grupo}`).includes(busca);
  });
}

/** Linhas agrupadas pelo grupo, na ordem dos grupos da tabela; grupo sem linha some. */
export function agruparNotas(linhas: readonly LinhaNota[]): GrupoNotas[] {
  return GRUPOS_NOTAS.map((grupo) => ({ grupo, linhas: linhas.filter((l) => l.grupo === grupo) })).filter((g) => g.linhas.length > 0);
}

export interface ResumoNotas {
  total: number;
  alteradas: number;
  conferidas: number;
}

export function resumoDasNotas(p: NotasDoProjeto): ResumoNotas {
  const todas = NOTAS_PADRAO.map((n) => linhaDaNota(p, n));
  return { total: todas.length, alteradas: todas.filter((l) => l.alterada).length, conferidas: todas.filter((l) => l.conferida).length };
}

/** Quantas vezes o padrão o valor pode ter antes de a tela pedir confirmação. */
export const FATOR_CONFIRMACAO = 10;

export type ValidacaoNota = { ok: true; valor: number; confirmar: boolean } | { ok: false };

/** Número digitado: recusa texto que não é número finito e valor negativo; pede confirmação acima de 10 vezes o padrão. */
export function validarValorNota(entrada: number | string, padrao: number): ValidacaoNota {
  const valor = typeof entrada === 'number' ? entrada : Number(entrada.trim().replace(',', '.'));
  if (typeof entrada === 'string' && entrada.trim() === '') return { ok: false };
  if (!Number.isFinite(valor) || valor < 0) return { ok: false };
  return { ok: true, valor, confirmar: padrao > 0 && valor > padrao * FATOR_CONFIRMACAO };
}

/** Data de hoje no formato `aaaa-mm-dd` (dia local). */
export function dataDeHoje(d: Date = new Date()): string {
  const dois = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

function padraoDe(chave: string): NotaPadrao {
  const n = NOTAS_PADRAO.find((x) => x.chave === chave);
  if (n === undefined) throw new Error(`Nota de projeto desconhecida: ${chave}`);
  return n;
}

/** Muda o valor da nota no projeto. A conferência cai (o selo volta a "conferir"); valor igual ao padrão apaga a nota. Um passo de desfazer. */
export function editarNota(alvo: AlvoDeComandos, chave: string, valor: number): void {
  const padrao = padraoDe(chave);
  alvo.transaction('Alterar nota de projeto', () => {
    if (Math.abs(valor - padrao.valor) <= 1e-9) alvo.exec({ type: 'resetNotaProjeto', chave });
    else alvo.exec({ type: 'setNotaProjeto', chave, valor });
  });
}

/** Volta a nota ao padrão (e apaga a conferência). */
export function voltarAoPadrao(alvo: AlvoDeComandos, chave: string): void {
  padraoDe(chave);
  alvo.transaction('Restaurar nota de projeto', () => alvo.exec({ type: 'resetNotaProjeto', chave }));
}

/** Volta todas as notas ao padrão numa só transação. Devolve quantas estavam gravadas no projeto. */
export function restaurarTodas(alvo: AlvoDeComandos): number {
  const chaves = Object.keys(alvo.project.notasProjeto ?? {});
  if (chaves.length === 0) return 0;
  alvo.transaction('Restaurar todas as notas de projeto', () => {
    for (const chave of chaves) alvo.exec({ type: 'resetNotaProjeto', chave });
  });
  return chaves.length;
}

/** Marca a nota como conferida por `nome` na `data`; o valor em uso fica gravado no projeto. Lança se o nome está vazio. */
export function marcarConferida(alvo: AlvoDeComandos, chave: string, nome: string, data: string = dataDeHoje()): void {
  padraoDe(chave);
  const quem = nome.trim();
  if (quem === '') throw new Error('Informe o nome de quem conferiu.');
  const valor = notaDe(alvo.project, chave);
  alvo.transaction('Conferir nota de projeto', () => alvo.exec({ type: 'setNotaProjeto', chave, valor, conferidoPor: quem, conferidoEm: data }));
}

/** Tira a marca de conferida (o valor do projeto fica). */
export function desmarcarConferida(alvo: AlvoDeComandos, chave: string): void {
  const padrao = padraoDe(chave);
  const valor = notaDe(alvo.project, chave);
  alvo.transaction('Desmarcar conferência da nota', () => {
    if (Math.abs(valor - padrao.valor) <= 1e-9) alvo.exec({ type: 'resetNotaProjeto', chave });
    else alvo.exec({ type: 'setNotaProjeto', chave, valor });
  });
}
