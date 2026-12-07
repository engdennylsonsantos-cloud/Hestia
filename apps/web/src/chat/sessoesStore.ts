/**
 * Ações de sessão do store do chat (nova, abrir, apagar, mudar a identidade do projeto). Ficam fora de `store.ts`
 * (limite de linhas) e recebem só o que precisam dele.
 */

import { juntarSessoes, lerSessao, moverSessoes, type ChatSessaoResumo } from './sessoes.ts';
import type { ChatPersistence } from './persistence.ts';
import type { ChatThread } from './types.ts';

/** O recorte do estado que estas ações leem/escrevem. */
export interface EstadoDeSessao {
  readonly projectId: string | null;
  readonly thread: ChatThread | null;
  readonly sessoes: readonly ChatSessaoResumo[];
  readonly streaming: boolean;
}

export interface DependenciasDeSessao<S extends EstadoDeSessao> {
  readonly get: () => S;
  readonly set: (parcial: Record<string, unknown>) => void;
  readonly persistencia: ChatPersistence;
  readonly novaThread: (projectId: string) => ChatThread;
  /** Zera o que pertence a UMA conversa aberta (resposta em curso, ferramentas, cartão, desfazer). */
  readonly zerarConversa: () => Record<string, unknown>;
  readonly interromper: () => number;
  readonly geracaoAtual: () => number;
}

export interface AcoesDeSessao {
  novaSessao(): Promise<void>;
  abrirSessao(threadId: string): Promise<void>;
  apagarSessao(threadId: string): Promise<void>;
  renomearProjeto(novoId: string): void;
}

export function criarAcoesDeSessao<S extends EstadoDeSessao>(d: DependenciasDeSessao<S>): AcoesDeSessao {
  const { get, set, persistencia } = d;
  return {
    async novaSessao() {
      const { projectId, thread, streaming } = get();
      if (!projectId) return;
      // Já está numa sessão vazia: não acumula sessões em branco.
      if (thread && thread.messages.length === 0 && !streaming) return;
      d.interromper();
      const nova = d.novaThread(projectId);
      set({ thread: nova, sessoes: juntarSessoes(get().sessoes, nova), ...d.zerarConversa() });
    },
    async abrirSessao(threadId) {
      const { projectId, thread } = get();
      if (!projectId || thread?.id === threadId) return;
      const minha = d.interromper();
      const alvo = await lerSessao(persistencia, projectId, threadId);
      if (minha !== d.geracaoAtual() || get().projectId !== projectId) return;
      if (!alvo) {
        set({ error: 'Essa sessão não está mais guardada.', sessoes: get().sessoes.filter((r) => r.id !== threadId) });
        return;
      }
      set({ thread: alvo, sessoes: juntarSessoes(get().sessoes, alvo), ...d.zerarConversa() });
    },
    async apagarSessao(threadId) {
      const { projectId, thread } = get();
      if (!projectId) return;
      const eraAberta = thread?.id === threadId;
      if (eraAberta) d.interromper();
      try {
        await persistencia.remove(projectId, threadId);
      } catch {
        // Sem armazenamento, apagar é só tirar da memória.
      }
      if (get().projectId !== projectId) return;
      const restantes = get().sessoes.filter((r) => r.id !== threadId);
      if (!eraAberta) {
        set({ sessoes: restantes });
        return;
      }
      const proximoId = restantes[0]?.id;
      const proxima = proximoId ? await lerSessao(persistencia, projectId, proximoId) : undefined;
      if (get().projectId !== projectId) return;
      const aberta = proxima ?? d.novaThread(projectId);
      set({ thread: aberta, sessoes: juntarSessoes(restantes, aberta), ...d.zerarConversa() });
    },
    renomearProjeto(novoId) {
      const { projectId, thread } = get();
      if (!projectId || projectId === novoId) return;
      // A persistência guarda por projeto: move as sessões já guardadas para a nova identidade.
      set({ projectId: novoId, thread: thread ? { ...thread, projectId: novoId } : thread });
      void moverSessoes(persistencia, projectId, novoId, () => get().thread);
    },
  };
}
