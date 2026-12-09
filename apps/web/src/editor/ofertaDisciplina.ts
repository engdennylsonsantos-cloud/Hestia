import { disciplinaExiste, type Discipline, type Id, type Project } from '@hestia/model';
import { create } from 'zustand';
import { resolveText, useI18n, type TextLike } from './i18n.ts';
import { useUi } from './state.ts';

/*
 * "Mudar para <disciplina>" (ficha M61). Quando o usuário tenta selecionar ou editar um elemento de disciplina em meio-tom (ou de
 * outra disciplina), a barra de status mostra o aviso de sempre e, ao lado, um botão que troca a disciplina de trabalho e MANTÉM a
 * seleção. A oferta nasce do aviso (mesmo texto) e some quando o aviso muda: o botão só aparece enquanto o aviso estiver na barra.
 * A troca é a mesma do seletor "Minha disciplina" da barra de vista (sessão, nunca no projeto).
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
 * Troca a disciplina de trabalho da vista e mantém a seleção (o clique que foi recusado entra nela). Só a disciplina pessoal muda:
 * o projeto não é tocado, então nada vai para o histórico.
 */
export function mudarParaDisciplina(disciplina: Discipline): void {
  const oferta = useOfertaDisciplina.getState().oferta;
  const ids = oferta?.ids ?? [];
  useUi.setState((s) => ({
    minhaDisciplina: disciplina,
    selection: [...new Set([...s.selection, ...ids])],
    status: '',
    previewTick: s.previewTick + 1,
  }));
  useOfertaDisciplina.getState().limpar();
}

/** Texto do aviso na língua atual (para os testes e a barra). */
export const idiomaAtual = (): Parameters<typeof resolveText>[1] => useI18n.getState().lang;
