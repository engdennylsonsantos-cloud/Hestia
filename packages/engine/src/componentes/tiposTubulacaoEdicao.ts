import { notaDe, type Command, type EdicaoTipoTubulacao, type Project } from '@hestia/model';
import type { TipoTubulacao } from './tiposTubulacao.ts';

/*
 * Edições do usuário sobre os tipos de tubulação (ficha M30): o padrão do tipo fica na tabela do motor e a edição fica em
 * `Project.tiposTubulacaoEdicoes` (gravada por `setTipoTubulacaoEdicao`, com desfazer). `tipoComEdicao` junta as duas coisas SEM mexer na
 * tabela: o tipo devolvido é uma cópia. Folha sem estado do motor, só o espelho das edições do projeto aberto (ver `usarEdicoesDoProjeto`).
 */

/** O que o motor lê do projeto para achar o tipo efetivo. */
export type ProjetoComEdicoes = Pick<Project, 'tiposTubulacaoEdicoes' | 'notasProjeto'>;

let ativas: Project['tiposTubulacaoEdicoes'];

/**
 * Espelho das edições do projeto aberto, para quem não recebe o projeto (a leitura do alinhamento da redução excêntrica, em
 * `alinhamentoExcentrica.ts`). Quem tem o projeto na mão e pede um tipo (`tipoDaFamiliaDeTubo(id, p)`, `regrasDoTubo(id, dominio, p)`)
 * atualiza o espelho de passagem.
 */
export function usarEdicoesDoProjeto(p: ProjetoComEdicoes | undefined): void {
  ativas = p?.tiposTubulacaoEdicoes;
}

/** Edição ativa do tipo `tipoId` (espelho do projeto aberto), se houver. */
export const edicaoAtivaDoTipo = (tipoId: string): EdicaoTipoTubulacao | undefined => ativas?.[tipoId];

/** O que as edições do projeto mudam, numa chave comparável (cache de quem guarda resultado por projeto). */
export function geracaoDasEdicoes(p: ProjetoComEdicoes | undefined): string {
  return JSON.stringify([p?.tiposTubulacaoEdicoes ?? null, p?.notasProjeto?.['barra.comprimentoTubo']?.valor ?? null]);
}

/** Cópia de `base` com as funções de `extra` que têm valor (texto, mesmo vazio: vazio = o tipo não oferece). */
export function sobreporRegras<R extends object>(base: R, extra: Partial<Record<string, string | undefined>> | undefined): R {
  const r: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [fn, fam] of Object.entries(extra ?? {})) if (fam !== undefined) r[fn] = fam;
  return r as unknown as R;
}

/** Tipo efetivo: o padrão da tabela com a edição do projeto por cima (e a nota do comprimento da barra, nos tipos que a seguem). */
export function tipoComEdicao(tipo: TipoTubulacao, p?: ProjetoComEdicoes): TipoTubulacao {
  if (!p) return tipo;
  const e = p.tiposTubulacaoEdicoes?.[tipo.id];
  const barraNota = tipo.comprimentoBarraDaNota === true ? notaDe(p, 'barra.comprimentoTubo') : Number.NaN;
  if (!e && !Number.isFinite(barraNota)) return tipo;
  const r: TipoTubulacao = { ...tipo, regras: sobreporRegras(tipo.regras, e?.regras) };
  if (e?.faixas) r.faixas = e.faixas.map((f) => ({ dnMin: f.dnMin, dnMax: f.dnMax, regras: { ...f.regras } }));
  if (e?.declividadePadrao !== undefined) r.declividadePadrao = e.declividadePadrao;
  if (e?.emendaDeBarra !== undefined) r.emendaDeBarra = e.emendaDeBarra;
  if (e?.alinhamentoExcentrica !== undefined) r.alinhamentoExcentrica = e.alinhamentoExcentrica;
  if (e?.trechoMinimoEntreConexoes !== undefined) r.trechoMinimoEntreConexoes = e.trechoMinimoEntreConexoes;
  if (e?.comprimentoBarra) r.comprimentoBarra = { ...(e.comprimentoBarra.padrao !== undefined ? { padrao: e.comprimentoBarra.padrao } : {}), ...(e.comprimentoBarra.porBitola ? { porBitola: e.comprimentoBarra.porBitola } : {}) };
  else if (Number.isFinite(barraNota) && barraNota > 0) r.comprimentoBarra = { ...tipo.comprimentoBarra, padrao: barraNota };
  return r;
}

/** Campo editável do tipo; `undefined` no valor tira o campo (volta ao padrão do tipo). */
export type MudancaDoTipo = { [K in keyof EdicaoTipoTubulacao]?: EdicaoTipoTubulacao[K] | undefined };

/**
 * Comando que grava a mudança sobre a edição atual do tipo `tipoId` no projeto (`setTipoTubulacaoEdicao`; 1 Ctrl+Z desfaz). É o que
 * substitui os `definir*` globais: nada muda na tabela do motor. Sem campo nenhum depois da mudança, o comando restaura o padrão (`null`).
 */
export function comandoEditarTipo(p: Pick<Project, 'tiposTubulacaoEdicoes'>, tipoId: string, mudanca: MudancaDoTipo): Command {
  const nova: Record<string, unknown> = { ...(p.tiposTubulacaoEdicoes?.[tipoId] ?? {}) };
  for (const [campo, valor] of Object.entries(mudanca)) {
    if (valor === undefined) delete nova[campo];
    else nova[campo] = valor;
  }
  return { type: 'setTipoTubulacaoEdicao', tipoId, edicao: Object.keys(nova).length === 0 ? null : (nova as EdicaoTipoTubulacao) };
}
