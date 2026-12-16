import { tabelasDoProjeto, TIPOS_CIRCUITO, validarTabelas, type Project, type TabelasDimensionamento, type TipoCircuito } from '@hestia/model';
import type { AlvoDeComandos } from './circuitosAcoes.ts';

/*
 * Edição das tabelas do dimensionamento básico (ficha M67): lógica pura sobre um rascunho (`TabelasDimensionamento` completo).
 * Todas as tabelas são "valor típico de mercado (conferir)". O rascunho nunca altera o projeto: só `salvarTabelas` grava, e grava
 * SÓ os campos que diferem do padrão (cópia igual ao padrão não fica no arquivo). Rascunho inválido não é gravado.
 */

export type TabelaDeLinhas = 'correntePorSecao' | 'fatorAgrupamento' | 'disjuntoresA';
export type ValorUnico = 'quedaMaximaPct' | 'resistividade' | 'fatorTemperatura';
export type CampoTabela = keyof TabelasDimensionamento;

export const CAMPOS_TABELA: readonly CampoTabela[] = ['correntePorSecao', 'fatorAgrupamento', 'secaoMinimaPorTipo', 'disjuntoresA', 'quedaMaximaPct', 'resistividade', 'fatorTemperatura'];

/** Padrão do dimensionamento: o que `tabelasDoProjeto` devolve para um projeto sem edição (cópia nova a cada chamada). */
export const tabelasPadrao = (): TabelasDimensionamento => tabelasDoProjeto({});

/** Rascunho para editar: as tabelas em uso no projeto (padrão com as edições por cima), em cópia. */
export const rascunhoDoProjeto = (p: Pick<Project, 'dimensionamentoEletrico'>): TabelasDimensionamento => tabelasDoProjeto(p);

const copia = (t: TabelasDimensionamento): TabelasDimensionamento => structuredClone(t);

/** Arredonda para as mensagens e para as linhas novas (até 2 casas). */
const arred = (n: number): number => Math.round(n * 100) / 100;

/** Linha nova no fim da tabela, derivada da última (o usuário ajusta): seção ×1,5, corrente ×1,2; um circuito a mais; disjuntor +10 A. */
export function adicionarLinha(t: TabelasDimensionamento, campo: TabelaDeLinhas): TabelasDimensionamento {
  const r = copia(t);
  if (campo === 'correntePorSecao') {
    const u = r.correntePorSecao[r.correntePorSecao.length - 1];
    r.correntePorSecao.push(u === undefined ? { secaoMm2: 1.5, correnteA: 17.5 } : { secaoMm2: arred(u.secaoMm2 * 1.5), correnteA: arred(u.correnteA * 1.2) });
  } else if (campo === 'fatorAgrupamento') {
    const u = r.fatorAgrupamento[r.fatorAgrupamento.length - 1];
    r.fatorAgrupamento.push(u === undefined ? { circuitos: 1, fator: 1 } : { circuitos: u.circuitos + 1, fator: u.fator });
  } else {
    const u = r.disjuntoresA[r.disjuntoresA.length - 1];
    r.disjuntoresA.push(u === undefined ? 6 : u + 10);
  }
  return r;
}

/** Tira a linha `indice`; índice fora da tabela não muda nada. Tabela que fica vazia é erro de validação, não é recusada aqui. */
export function removerLinha(t: TabelasDimensionamento, campo: TabelaDeLinhas, indice: number): TabelasDimensionamento {
  const r = copia(t);
  const lista = r[campo] as unknown[];
  if (indice >= 0 && indice < lista.length) lista.splice(indice, 1);
  return r;
}

export type ColunaLinha = 'secaoMm2' | 'correnteA' | 'circuitos' | 'fator' | 'valor';

/** Muda um número de uma linha. `valor` não finito é ignorado (a tela já recusa texto que não é número). */
export function editarCelula(t: TabelasDimensionamento, campo: TabelaDeLinhas, indice: number, coluna: ColunaLinha, valor: number): TabelasDimensionamento {
  if (!Number.isFinite(valor)) return t;
  const r = copia(t);
  if (campo === 'disjuntoresA') {
    if (indice >= 0 && indice < r.disjuntoresA.length) r.disjuntoresA[indice] = valor;
    return r;
  }
  const linha = (r[campo] as unknown as Array<Record<string, number>>)[indice];
  if (linha !== undefined && coluna in linha) linha[coluna] = valor;
  return r;
}

export function editarValorUnico(t: TabelasDimensionamento, campo: ValorUnico, valor: number): TabelasDimensionamento {
  return Number.isFinite(valor) ? { ...copia(t), [campo]: valor } : t;
}

export function editarSecaoMinima(t: TabelasDimensionamento, tipo: TipoCircuito, valor: number): TabelasDimensionamento {
  if (!Number.isFinite(valor)) return t;
  const r = copia(t);
  r.secaoMinimaPorTipo[tipo] = valor;
  return r;
}

/** Volta uma tabela ao padrão (o resto do rascunho fica). */
export function restaurarCampo(t: TabelasDimensionamento, campo: CampoTabela): TabelasDimensionamento {
  return { ...copia(t), [campo]: tabelasPadrao()[campo] };
}

/** Volta todas as tabelas ao padrão. */
export const restaurarTudo = (): TabelasDimensionamento => tabelasPadrao();

const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Os campos do rascunho que diferem do padrão: é o que vai para o projeto. */
export function diferencasDoPadrao(t: TabelasDimensionamento): Partial<TabelasDimensionamento> {
  const padrao = tabelasPadrao();
  const saida: Record<string, unknown> = {};
  for (const campo of CAMPOS_TABELA) if (!igual(t[campo], padrao[campo])) saida[campo] = structuredClone(t[campo]);
  return saida as Partial<TabelasDimensionamento>;
}

/** O campo difere do padrão? (a tela mostra "restaurar" só nesse caso). */
export const campoAlterado = (t: TabelasDimensionamento, campo: CampoTabela): boolean => !igual(t[campo], tabelasPadrao()[campo]);

/** Mensagens de erro do rascunho (vazio = pode salvar): regras de `validarTabelas` e seção mínima ausente. */
export function errosDoRascunho(t: TabelasDimensionamento): string[] {
  const erros = validarTabelas(t);
  return erros;
}

/** Tipos de circuito na ordem da tabela, para a tela. */
export const TIPOS_DA_TABELA: readonly TipoCircuito[] = TIPOS_CIRCUITO;

/** JSON com as chaves em ordem, para comparar tabelas por valor. */
function estavel(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) => (x !== null && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}

/** Grava o rascunho como `setTabelasDimensionamento` (só a diferença; sem diferença volta ao padrão). Lança se o rascunho é inválido. */
export function salvarTabelas(alvo: AlvoDeComandos, rascunho: TabelasDimensionamento): void {
  const erros = errosDoRascunho(rascunho);
  if (erros.length > 0) throw new Error(erros[0]);
  const dif = diferencasDoPadrao(rascunho);
  const atual = alvo.project.dimensionamentoEletrico?.tabelas;
  if (Object.keys(dif).length === 0 && (atual === undefined || Object.keys(atual).length === 0)) return;
  // Rascunho igual ao que o projeto já guarda: nada a gravar (nenhum passo de desfazer à toa).
  if (atual !== undefined && estavel(dif) === estavel(atual)) return;
  alvo.transaction('Editar tabelas de dimensionamento', () => {
    alvo.exec({ type: 'setTabelasDimensionamento', tabelas: Object.keys(dif).length === 0 ? null : dif });
  });
}
