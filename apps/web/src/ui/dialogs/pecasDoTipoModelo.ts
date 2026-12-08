import { comandoEditarTipo, CONEXOES_POR_DOMINIO, declividadeDoTipo, reaplicarTipoNaRede, tipoComEdicao, TIPOS_TUBULACAO, type FaixaDeDn, type TipoTubulacao } from '@hestia/engine';
import { familiaDaBiblioteca, FUNCOES_PECA_TUBULACAO, type Command, type FuncaoPecaTubulacao, type Project } from '@hestia/model';
import type { AlvoDeComandos } from '../circuitos/circuitosAcoes.ts';

/*
 * Tela "Peças do tipo" (ficha M31), parte pura: a tabela função x faixa de DN de um tipo de tubulação, as famílias que cada célula aceita e
 * os comandos que a edição gera (`setTipoTubulacaoEdicao`, 1 Ctrl+Z). Nada aqui lê a tela nem muda a tabela do motor.
 */

/** Linhas da tabela: as funções de peça, na ordem do modelo. */
export const FUNCOES_DA_TABELA: readonly FuncaoPecaTubulacao[] = FUNCOES_PECA_TUBULACAO;

/** Uma coluna: o padrão do tipo (`faixa` nulo) ou uma faixa de DN (índice na lista de faixas do tipo). */
export interface ColunaDaTabela {
  faixa: number | null;
  dnMin: number | null;
  dnMax: number | null;
}

export interface OpcaoDeFamilia {
  id: string;
  nome: string;
}

/** O tipo `tipoId` com as edições do projeto por cima (cópia); `undefined` se o id não é de um tipo do motor. */
export function tipoDoProjeto(p: Project, tipoId: string): TipoTubulacao | undefined {
  const base = TIPOS_TUBULACAO.find((t) => t.id === tipoId);
  return base ? tipoComEdicao(base, p) : undefined;
}

/** O tipo tem edição gravada no projeto? */
export const tipoEditado = (p: Project, tipoId: string): boolean => p.tiposTubulacaoEdicoes?.[tipoId] !== undefined;

/** Colunas da tabela: "padrão do tipo" e uma por faixa (sem faixa, uma coluna só). */
export function colunasDoTipo(tipo: TipoTubulacao): ColunaDaTabela[] {
  return [{ faixa: null, dnMin: null, dnMax: null }, ...(tipo.faixas ?? []).map((f, i) => ({ faixa: i, dnMin: f.dnMin, dnMax: f.dnMax }))];
}

const idDe = (r: object | undefined, funcao: FuncaoPecaTubulacao): string | undefined => (r as Record<string, string | undefined> | undefined)?.[funcao];

/** Id da família da célula (texto vazio = "Nenhuma"). Na faixa, a função que a faixa não cita vale a do padrão do tipo. */
export function idDaCelula(tipo: TipoTubulacao, coluna: ColunaDaTabela, funcao: FuncaoPecaTubulacao): string {
  const base = idDe(tipo.regras, funcao) ?? '';
  if (coluna.faixa === null) return base;
  return idDe(tipo.faixas?.[coluna.faixa]?.regras, funcao) ?? base;
}

/**
 * Famílias que a célula aceita: as que os tipos do mesmo domínio e as regras fixas do domínio usam para essa função, mais as que já
 * estão em uso no tipo (nunca some a escolha atual). Nome da família do projeto, senão da biblioteca, senão o próprio id.
 */
export function opcoesDaFuncao(p: Project, tipo: TipoTubulacao, funcao: FuncaoPecaTubulacao): OpcaoDeFamilia[] {
  const ids = new Set<string>();
  const junta = (id: string | undefined): void => { if (id) ids.add(id); };
  for (const t of TIPOS_TUBULACAO) {
    if (t.dominio !== tipo.dominio) continue;
    junta(idDe(t.regras, funcao));
    for (const f of t.faixas ?? []) junta(idDe(f.regras, funcao));
  }
  junta(idDe(CONEXOES_POR_DOMINIO[tipo.dominio], funcao));
  junta(idDe(tipo.regras, funcao));
  for (const f of tipo.faixas ?? []) junta(idDe(f.regras, funcao));
  const nome = (id: string): string => p.componentFamilies?.[id]?.nome ?? familiaDaBiblioteca(id)?.nome ?? id;
  return [...ids].map((id) => ({ id, nome: nome(id) })).sort((a, b) => a.nome.localeCompare(b.nome));
}

type Regras = Partial<Record<FuncaoPecaTubulacao, string>>;

const semVazio = (r: Regras): Regras | undefined => (Object.keys(r).length === 0 ? undefined : r);
const faixasAtuais = (tipo: TipoTubulacao): FaixaDeDn[] => (tipo.faixas ?? []).map((f) => ({ dnMin: f.dnMin, dnMax: f.dnMax, regras: { ...f.regras } }));

/**
 * Comando que troca a família da célula. No padrão do tipo, escolher a família original tira a edição daquela função; na faixa, a
 * escolha fica gravada na faixa (texto vazio = nenhuma peça nessa faixa).
 */
export function comandoDaCelula(p: Project, tipoId: string, coluna: ColunaDaTabela, funcao: FuncaoPecaTubulacao, familiaId: string): Command {
  if (coluna.faixa === null) {
    const original = idDe(TIPOS_TUBULACAO.find((t) => t.id === tipoId)?.regras, funcao) ?? '';
    const regras: Regras = { ...(p.tiposTubulacaoEdicoes?.[tipoId]?.regras ?? {}) };
    if (familiaId === original) delete regras[funcao];
    else regras[funcao] = familiaId;
    return comandoEditarTipo(p, tipoId, { regras: semVazio(regras) });
  }
  const tipo = tipoDoProjeto(p, tipoId);
  const faixas = tipo ? faixasAtuais(tipo) : [];
  const alvo = faixas[coluna.faixa];
  if (alvo) alvo.regras[funcao] = familiaId;
  return comandoEditarTipo(p, tipoId, { faixas });
}

/** Motivo de uma faixa nova ou editada não valer (DN inválido ou sobreposta a outra); `null` se vale. */
export function motivoFaixaInvalida(faixas: readonly FaixaDeDn[], dnMin: number, dnMax: number): string | null {
  if (!(Number.isFinite(dnMin) && Number.isFinite(dnMax) && dnMin > 0 && dnMax > 0)) return 'dn_invalido';
  if (dnMax < dnMin) return 'dn_invertido';
  return faixas.some((f) => dnMin <= f.dnMax && f.dnMin <= dnMax) ? 'sobreposta' : null;
}

/** Comando que acrescenta a faixa [dnMin, dnMax] (sem regras próprias: ela começa igual ao padrão). `null` se a faixa não vale. */
export function comandoAdicionarFaixa(p: Project, tipoId: string, dnMin: number, dnMax: number): Command | null {
  const tipo = tipoDoProjeto(p, tipoId);
  if (!tipo || motivoFaixaInvalida(tipo.faixas ?? [], dnMin, dnMax) !== null) return null;
  const faixas = [...faixasAtuais(tipo), { dnMin, dnMax, regras: {} }].sort((a, b) => a.dnMin - b.dnMin);
  return comandoEditarTipo(p, tipoId, { faixas });
}

/** Comando que tira a faixa de índice `indice`; sem faixa nenhuma depois, o campo some da edição. */
export function comandoRemoverFaixa(p: Project, tipoId: string, indice: number): Command | null {
  const tipo = tipoDoProjeto(p, tipoId);
  if (!tipo || !tipo.faixas?.[indice]) return null;
  const faixas = faixasAtuais(tipo).filter((_f, i) => i !== indice);
  return comandoEditarTipo(p, tipoId, { faixas: faixas.length === 0 ? undefined : faixas });
}

/** Campos do tipo (fora da tabela) que a tela edita. */
export type CampoDoTipo = 'declividadePadrao' | 'comprimentoBarra' | 'emendaDeBarra' | 'trechoMinimoEntreConexoes' | 'alinhamentoExcentrica';

/** Quais campos o tipo oferece: declividade só onde há padrão, barra e emenda só onde há barra, alinhamento só com redução excêntrica. */
export function camposDoTipo(tipo: TipoTubulacao): CampoDoTipo[] {
  const campos: CampoDoTipo[] = [];
  if (tipo.declividadeNota !== undefined || tipo.declividadePadrao !== undefined) campos.push('declividadePadrao');
  if (!tipo.semConexoes) campos.push('comprimentoBarra', 'emendaDeBarra');
  campos.push('trechoMinimoEntreConexoes');
  if (tipo.alinhamentoExcentrica !== undefined) campos.push('alinhamentoExcentrica');
  return campos;
}

/** O campo difere do padrão do tipo (há valor editado no projeto)? */
export function campoEditado(p: Project, tipoId: string, campo: CampoDoTipo): boolean {
  return p.tiposTubulacaoEdicoes?.[tipoId]?.[campo] !== undefined;
}

/** Valor do campo, para mostrar: o efetivo (padrão do tipo, nota do projeto ou edição). A declividade é a do menor DN do tipo. */
export function valorDoCampo(p: Project, tipo: TipoTubulacao, campo: CampoDoTipo): number | string | null {
  switch (campo) {
    case 'declividadePadrao': return declividadeDoTipo(tipo, tipo.bitolas?.[0] ?? 100, p);
    case 'comprimentoBarra': return tipo.comprimentoBarra?.padrao ?? null;
    case 'emendaDeBarra': return tipo.emendaDeBarra ?? '';
    case 'trechoMinimoEntreConexoes': return tipo.trechoMinimoEntreConexoes;
    case 'alinhamentoExcentrica': return tipo.alinhamentoExcentrica ?? 'fundo';
  }
}

/** Comando que grava o valor do campo; `undefined` volta o campo ao padrão do tipo. */
export function comandoDoCampo(p: Project, tipoId: string, campo: CampoDoTipo, valor: number | string | undefined): Command {
  if (campo === 'comprimentoBarra') return comandoEditarTipo(p, tipoId, { comprimentoBarra: typeof valor === 'number' ? { padrao: valor } : undefined });
  if (campo === 'emendaDeBarra') return comandoEditarTipo(p, tipoId, { emendaDeBarra: valor === 'bolsa_direta' || valor === 'luva' || valor === 'uniao' ? valor : undefined });
  if (campo === 'alinhamentoExcentrica') return comandoEditarTipo(p, tipoId, { alinhamentoExcentrica: valor === 'fundo' || valor === 'topo' ? valor : undefined });
  const numero = typeof valor === 'number' ? valor : undefined;
  return comandoEditarTipo(p, tipoId, campo === 'declividadePadrao' ? { declividadePadrao: numero } : { trechoMinimoEntreConexoes: numero });
}

/** Comando que restaura o padrão do tipo (apaga toda a edição dele no projeto). */
export const comandoRestaurarTipo = (tipoId: string): Command => ({ type: 'setTipoTubulacaoEdicao', tipoId, edicao: null });

export interface ResultadoReaplicar {
  ok: boolean;
  /** Quantas trocas o plano fez. */
  trocas: number;
  /** Motivo da recusa, quando `ok` é falso e o plano o traz. */
  motivo: string;
}

/**
 * Reaplica as regras do tipo (com as edições) na rede ligada ao tubo do tipo, num só passo de desfazer. O plano vem do motor
 * (`reaplicarTipoNaRede`): recusado, nada muda.
 */
export function reaplicarNaRede(alvo: AlvoDeComandos, tipoId: string): ResultadoReaplicar {
  const tipo = TIPOS_TUBULACAO.find((t) => t.id === tipoId);
  if (!tipo) return { ok: false, trocas: 0, motivo: '' };
  const plano = reaplicarTipoNaRede(alvo.project, tipo.regras.tubo) as unknown as { ok: boolean; comandos?: readonly Command[]; motivo?: string; recusa?: string };
  const comandos = plano.comandos ?? [];
  if (!plano.ok) return { ok: false, trocas: 0, motivo: plano.motivo ?? plano.recusa ?? '' };
  if (comandos.length > 0) alvo.transaction('Reaplicar tipo de tubulação na rede', () => { for (const c of comandos) alvo.exec(c); });
  return { ok: true, trocas: comandos.length, motivo: '' };
}
