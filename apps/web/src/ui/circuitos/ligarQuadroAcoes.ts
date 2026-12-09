import { planejarLigacaoDeTodos, planejarLigacaoDoCircuito, resumoDaLigacao, type PlanoLigacao } from '@hestia/engine';
import { gravarLigacoes } from '@hestia/tools';
import type { Id, ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { t as traduzir, useI18n, type Lang } from '../../editor/i18n.ts';
import { goToIssue } from '../../editor/goToIssue.ts';
import { useUi } from '../../editor/state.ts';

/*
 * "Ligar circuito ao quadro" e "Ligar todos os circuitos ao quadro" (ficha M54). O plano é calculado pelo motor (sem alterar o
 * projeto) e gravado numa transação só; o resumo diz, por circuito, o que foi ligado e o que ficou sem caminho, com "Ir para".
 */

export interface LinhaResumoLigacao {
  circuitoId: Id;
  texto: string;
  /** Elemento para onde "Ir para" leva (o primeiro ponto sem caminho, ou o primeiro ponto do circuito). */
  irPara?: Id;
}

export interface ResultadoLigarQuadro {
  gravados: number;
  linhas: LinhaResumoLigacao[];
}

function linhas(store: ProjectStore, planos: readonly PlanoLigacao[], recusados: ReadonlySet<Id>, lang: Lang): LinhaResumoLigacao[] {
  const p = store.project;
  return planos.map((plano) => {
    const semCaminho = plano.semLigacao[0]?.componenteId;
    const recusada = recusados.has(plano.circuitoId);
    const base = resumoDaLigacao(p, plano);
    const texto = recusada
      ? traduzir(lang, 'm54_sem_caminho_recusado', { nome: p.circuitosEletricos?.[plano.circuitoId]?.nome ?? plano.circuitoId })
      : base.replace('a ligar', 'ligado');
    const primeiro = semCaminho ?? p.circuitosEletricos?.[plano.circuitoId]?.pontos[0]?.componenteId;
    return { circuitoId: plano.circuitoId, texto, ...(primeiro !== undefined ? { irPara: primeiro } : {}) };
  });
}

function gravar(store: ProjectStore, planos: PlanoLigacao[]): ResultadoLigarQuadro {
  const r = gravarLigacoes(store, useUi.getState().levelId, planos);
  return { gravados: r.gravados, linhas: linhas(store, planos, new Set(r.recusados.map((x) => x.circuitoId)), useI18n.getState().lang) };
}

/** Liga TODOS os circuitos ao quadro numa transação (Ctrl+Z desfaz o conjunto). */
export function ligarTodosAoQuadro(store: ProjectStore = editor.store): ResultadoLigarQuadro {
  return gravar(store, planejarLigacaoDeTodos(store.project));
}

/** Liga um circuito ao quadro (o dele, ou o único do projeto). */
export function ligarCircuitoAoQuadro(circuitoId: Id, store: ProjectStore = editor.store): ResultadoLigarQuadro {
  return gravar(store, [planejarLigacaoDoCircuito(store.project, circuitoId)]);
}

/** Leva a vista ao elemento (troca de pavimento só quando preciso) e o seleciona. */
export function irParaElemento(id: Id, mensagem: string): void {
  goToIssue({ severity: 'warning', code: 'ligar-quadro', message: mensagem, elementId: id });
  const el = editor.project.elements[id];
  const v = editor.viewport();
  if (el?.kind === 'component' && v) editor.setViewport({ ...v, cx: el.x, cy: el.y });
}
