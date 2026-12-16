import { NOTAS_PADRAO, TIPOS_CIRCUITO, tabelasDoProjeto, validarTabelas, type Project, type TabelasDimensionamento, type TipoCircuito } from '@hestia/model';

/*
 * Arquivo de notas como padrão do escritório (ficha M72): `serializarNotas` grava só o que difere do padrão (notas de projeto e
 * tabelas do dimensionamento básico) e `lerNotas` lê o arquivo de outra pessoa. O arquivo é dado NÃO confiável: só entram números
 * finitos e não negativos, em chaves de nota conhecidas, e tabelas com a forma certa; o resto vira aviso. Nada é executado e
 * nenhuma conferência é trazida do arquivo (quem confere é o projeto).
 */

export const FORMATO_NOTAS = 'hestia-notas';
export const VERSAO_NOTAS = 1;
export const NOME_ARQUIVO_NOTAS = 'notas-hestia.json';

export interface NotasLidas {
  /** Chave de nota conhecida → valor (finito, não negativo). */
  notas: Record<string, number>;
  /** Só os campos de tabela que passaram na forma e na validação. */
  tabelas?: Partial<TabelasDimensionamento>;
  /** Mensagens em português do que foi ignorado. */
  avisos: string[];
}

/** O arquivo não pode ser usado: não é JSON, é de outro formato ou de uma versão mais nova. A mensagem é para a pessoa. */
export class ErroArquivoNotas extends Error {}

const CHAVES_CONHECIDAS: ReadonlySet<string> = new Set(NOTAS_PADRAO.map((n) => n.chave));
const PADRAO_POR_CHAVE: ReadonlyMap<string, number> = new Map(NOTAS_PADRAO.map((n) => [n.chave, n.valor]));

const finito = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const registro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Texto do arquivo com as notas do projeto que diferem do padrão e as tabelas editadas. */
export function serializarNotas(p: Pick<Project, 'notasProjeto' | 'dimensionamentoEletrico'>): string {
  const notas: Record<string, number> = {};
  for (const [chave, nota] of Object.entries(p.notasProjeto ?? {})) {
    const padrao = PADRAO_POR_CHAVE.get(chave);
    if (padrao === undefined || !finito(nota.valor)) continue;
    if (Math.abs(nota.valor - padrao) > 1e-9) notas[chave] = nota.valor;
  }
  const tabelas = p.dimensionamentoEletrico?.tabelas;
  const corpo: Record<string, unknown> = { formato: FORMATO_NOTAS, versao: VERSAO_NOTAS, notas };
  if (tabelas !== undefined && Object.keys(tabelas).length > 0) corpo.tabelas = tabelas;
  return JSON.stringify(corpo, null, 2) + '\n';
}

// --- Tabelas ---------------------------------------------------------------------------------------------------------------

/** Linhas `{ a, b }` só com números finitos; devolve cópia limpa (sem propriedades extras) ou `undefined`. */
function listaDePares<A extends string, B extends string>(v: unknown, a: A, b: B): Array<Record<A | B, number>> | undefined {
  if (!Array.isArray(v) || v.length === 0) return undefined;
  const out: Array<Record<A | B, number>> = [];
  for (const l of v) {
    if (!registro(l)) return undefined;
    const x = l[a];
    const y = l[b];
    if (!finito(x) || !finito(y)) return undefined;
    out.push({ [a]: x, [b]: y } as Record<A | B, number>);
  }
  return out;
}

/** Valor do campo de tabela com a forma certa, ou `undefined` quando a forma está errada. */
function campoDeTabela(campo: keyof TabelasDimensionamento, v: unknown): TabelasDimensionamento[typeof campo] | undefined {
  switch (campo) {
    case 'correntePorSecao': return listaDePares(v, 'secaoMm2', 'correnteA');
    case 'fatorAgrupamento': return listaDePares(v, 'circuitos', 'fator');
    case 'disjuntoresA': return Array.isArray(v) && v.length > 0 && v.every(finito) ? [...(v as number[])] : undefined;
    case 'secaoMinimaPorTipo': {
      if (!registro(v) || !TIPOS_CIRCUITO.every((t) => finito(v[t]))) return undefined;
      return Object.fromEntries(TIPOS_CIRCUITO.map((t) => [t, v[t] as number])) as Record<TipoCircuito, number>;
    }
    case 'quedaMaximaPct':
    case 'resistividade':
    case 'fatorTemperatura':
      return finito(v) ? v : undefined;
  }
}

const CAMPOS_TABELA: readonly (keyof TabelasDimensionamento)[] = ['correntePorSecao', 'fatorAgrupamento', 'secaoMinimaPorTipo', 'disjuntoresA', 'quedaMaximaPct', 'resistividade', 'fatorTemperatura'];

function lerTabelas(bruto: unknown, avisos: string[]): Partial<TabelasDimensionamento> | undefined {
  if (bruto === undefined) return undefined;
  if (!registro(bruto)) {
    avisos.push('As tabelas do arquivo não têm a forma esperada e foram ignoradas.');
    return undefined;
  }
  for (const k of Object.keys(bruto)) if (!(CAMPOS_TABELA as readonly string[]).includes(k)) avisos.push(`Tabela desconhecida ignorada: ${k}.`);
  const base = tabelasDoProjeto({});
  const saida: Record<string, unknown> = {};
  for (const campo of CAMPOS_TABELA) {
    if (!(campo in bruto)) continue;
    const valor = campoDeTabela(campo, bruto[campo]);
    if (valor === undefined) {
      avisos.push(`A tabela "${campo}" tem a forma errada e foi ignorada.`);
      continue;
    }
    const problemas = validarTabelas({ ...base, [campo]: valor });
    if (problemas.length > 0) {
      avisos.push(`A tabela "${campo}" foi ignorada: ${problemas[0]}`);
      continue;
    }
    saida[campo] = valor;
  }
  return Object.keys(saida).length === 0 ? undefined : (saida as Partial<TabelasDimensionamento>);
}

// --- Leitura ---------------------------------------------------------------------------------------------------------------

/** Lê o texto de um arquivo de notas. Lança `ErroArquivoNotas` se o arquivo não serve; o que só está errado em parte vira aviso. */
export function lerNotas(texto: string): NotasLidas {
  if (texto.trim() === '') throw new ErroArquivoNotas('O arquivo está vazio.');
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    throw new ErroArquivoNotas('O arquivo não é um JSON válido.');
  }
  if (!registro(bruto) || bruto.formato !== FORMATO_NOTAS) throw new ErroArquivoNotas('O arquivo não é um arquivo de notas do Hestia.');
  if (!finito(bruto.versao) || bruto.versao < 1) throw new ErroArquivoNotas('O arquivo de notas não informa a versão.');
  if (bruto.versao > VERSAO_NOTAS) throw new ErroArquivoNotas('O arquivo de notas é de uma versão mais nova do Hestia; atualize o programa para abrir.');
  const avisos: string[] = [];
  const notas: Record<string, number> = {};
  const brutas = bruto.notas;
  if (brutas !== undefined && !registro(brutas)) avisos.push('A lista de notas do arquivo não tem a forma esperada e foi ignorada.');
  else {
    for (const [chave, valor] of Object.entries(brutas ?? {})) {
      if (!CHAVES_CONHECIDAS.has(chave)) avisos.push(`Nota desconhecida ignorada: ${chave}.`);
      else if (!finito(valor) || valor < 0) avisos.push(`Valor inválido ignorado em ${chave}.`);
      else notas[chave] = valor;
    }
  }
  const tabelas = lerTabelas(bruto.tabelas, avisos);
  return { notas, ...(tabelas !== undefined ? { tabelas } : {}), avisos };
}
