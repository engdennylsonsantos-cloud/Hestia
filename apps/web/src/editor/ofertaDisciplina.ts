import { disciplinaExiste, type Discipline, type Id, type Project } from '@hestia/model';
import { create } from 'zustand';
import { editor } from './controller.ts';
import { resolveText, useI18n, type TextLike } from './i18n.ts';
import { useUi } from './state.ts';

/*
 * "Mudar para <disciplina>" (ficha M61, revisto pela decisão 0063). Quando o usuário tenta selecionar ou editar um elemento de outra
 * disciplina, a barra de status mostra o aviso de sempre e, ao lado, um botão que troca a disciplina DA VISTA e MANTÉM a seleção. A oferta
 * nasce do aviso (mesmo texto) e some quando o aviso muda: o botão só aparece enquanto o aviso estiver na barra. A troca grava na propriedade
 * da vista (planta padrão, planta de disciplina, corte/elevação ou 3D), num passo de desfazer; não existe mais um segundo valor de sessão.
 */

export interface OfertaDeDisciplina {
  disciplina: Discipline;
  /** O aviso que a oferta acompanha (o botão só aparece enquanto a barra mostra este texto). */
  mensagem: TextLike;
  /** Elementos que o usuário tentou usar: entram na seleção depois da troca. */
  ids: Id[];
}

interface OfertaState {
  oferta: OfertaDeDisciplina | null;
  ofertar: (o: OfertaDeDisciplina) => void;
  limpar: () => void;
}

export const useOfertaDisciplina = create<OfertaState>((set) => ({
  oferta: null,
  ofertar: (oferta) => set({ oferta }),
  limpar: () => set({ oferta: null }),
}));

/**
 * Oferece a troca para qualquer disciplina que exista (as embutidas e as criadas no gerenciador, vistas em `p`; `geral` não tem botão).
 * Sem `p`, só as embutidas existem. O botão e a troca são os mesmos para todas.
 */
export function ofertarMudancaDeDisciplina(disciplina: string, mensagem: TextLike, ids: readonly Id[] = [], p: Pick<Project, 'disciplines'> = {}): void {
  if (!disciplinaExiste(p, disciplina)) {
    useOfertaDisciplina.getState().limpar();
    return;
  }
  useOfertaDisciplina.getState().ofertar({ disciplina, mensagem, ids: [...ids] });
}

/** A oferta ainda vale para o aviso que está na barra de status? */
export function ofertaVisivel(oferta: OfertaDeDisciplina | null, status: TextLike, lang: Parameters<typeof resolveText>[1]): boolean {
  return oferta !== null && resolveText(oferta.mensagem, lang) === resolveText(status, lang);
}

/**
 * Grava `disciplina` na propriedade da vista ativa (decisão 0063), num passo de desfazer: planta padrão (`Level.discipline`), planta de
 * disciplina (`PlanView.discipline`), corte/elevação (`SectionView.discipline`) ou 3D (`View3DSettings.discipline`). Devolve false quando a
 * vista ativa não tem disciplina própria (prancha, estúdio da face ou vista inexistente).
 */
export function definirDisciplinaDaVistaAtiva(disciplina: Discipline): boolean {
  const s = useUi.getState();
  const p = editor.project;
  if (s.view === 'plan' && (s.planKind ?? 'floor') === 'floor' && p.levels.some((l) => l.id === s.levelId)) {
    if (s.planViewId && p.planViews?.some((v) => v.id === s.planViewId)) {
      editor.store.exec({ type: 'updatePlanView', id: s.planViewId, patch: { discipline: disciplina } }, undefined, useI18n.getState().lang);
    } else {
      editor.store.exec({ type: 'setLevelDiscipline', levelId: s.levelId, discipline: disciplina }, undefined, useI18n.getState().lang);
    }
    return true;
  }
  if (s.view === 'section' && s.sectionId && p.views.some((v) => v.id === s.sectionId)) {
    const erro = editor.updateView(s.sectionId, { discipline: disciplina });
    if (erro) useUi.setState({ status: erro });
    return erro === null;
  }
  if (s.view === '3d') {
    if (s.view3dViewId && p.view3dViews?.some((v) => v.id === s.view3dViewId)) {
      editor.store.exec({ type: 'updateView3d', id: s.view3dViewId, patch: { discipline: disciplina } }, undefined, useI18n.getState().lang);
    } else {
      editor.store.exec({ type: 'setView3dDiscipline', discipline: disciplina }, undefined, useI18n.getState().lang);
    }
    return true;
  }
  return false;
}

/**
 * Troca a disciplina da vista ativa e mantém a seleção (o clique que foi recusado entra nela). A propriedade da vista muda no projeto
 * (passo de desfazer); a sessão não guarda um segundo valor (decisão 0063).
 */
export function mudarParaDisciplina(disciplina: Discipline): void {
  const oferta = useOfertaDisciplina.getState().oferta;
  const ids = oferta?.ids ?? [];
  definirDisciplinaDaVistaAtiva(disciplina);
  useUi.setState((s) => ({
    selection: [...new Set([...s.selection, ...ids])],
    status: '',
    previewTick: s.previewTick + 1,
  }));
  useOfertaDisciplina.getState().limpar();
}

/** Texto do aviso na língua atual (para os testes e a barra). */
export const idiomaAtual = (): Parameters<typeof resolveText>[1] => useI18n.getState().lang;
