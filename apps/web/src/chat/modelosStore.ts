/**
 * Busca do catálogo de modelos (`chat.models`) do store do chat. Fica fora de `store.ts` (limite de linhas) e recebe
 * só o que precisa dele; o contador de gerações descarta respostas de buscas antigas.
 */

import { normalizarModelos } from './modelos.ts';
import type { ChatTransport } from './client.ts';
import type { ChatModel, ChatModelsRequest } from './types.ts';

export interface EstadoDeModelos {
  readonly modelos: readonly ChatModel[];
  readonly modelosBaseUrl: string | null;
}

export interface DependenciasDeModelos<S extends EstadoDeModelos> {
  readonly get: () => S;
  readonly set: (parcial: Record<string, unknown>) => void;
  readonly transporte: () => ChatTransport | null;
}

export interface AcoesDeModelos {
  buscarModelos(request: ChatModelsRequest): Promise<void>;
  limparModelos(): void;
}

const mensagemDe = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro)).slice(0, 300);

export function criarAcoesDeModelos<S extends EstadoDeModelos>({ get, set, transporte }: DependenciasDeModelos<S>): AcoesDeModelos {
  /** Invalida buscas de modelos antigas quando a base/provedor muda. */
  let geracaoModelos = 0;
  return {
    async buscarModelos(request) {
      const atual = transporte();
      const baseUrl = request.baseUrl?.trim() ?? '';
      if (!atual) {
        set({ buscandoModelos: false, erroModelos: 'Conecte o bridge em loopback para buscar os modelos.' });
        return;
      }
      const apiKey = request.apiKey?.trim();
      const minha = ++geracaoModelos;
      set({
        buscandoModelos: true,
        erroModelos: null,
        // Base nova é catálogo novo: não mostra a lista do provedor anterior (nem durante a busca).
        modelos: baseUrl !== '' && baseUrl === get().modelosBaseUrl ? get().modelos : [],
        modelosBaseUrl: baseUrl || null,
        modelosProvedor: null,
      });
      try {
        const resultado = await atual.models({ ...(baseUrl ? { baseUrl } : {}), ...(apiKey ? { apiKey } : {}) });
        if (minha !== geracaoModelos || transporte() !== atual) return;
        set({
          modelos: normalizarModelos(resultado.models),
          buscandoModelos: false,
          erroModelos: null,
          // Base detectada pelo bridge (ou a pedida): é a que o `chat.configure` seguinte usa, sem reenviar a chave.
          modelosBaseUrl: resultado.baseUrl ?? (baseUrl || null),
          modelosProvedor: resultado.provider ?? null,
        });
      } catch (erro) {
        if (minha !== geracaoModelos || transporte() !== atual) return;
        // Sem lista, o campo de modelo continua aceitando o nome digitado (fallback manual).
        set({ modelos: [], buscandoModelos: false, erroModelos: mensagemDe(erro), modelosBaseUrl: baseUrl || null });
      }
    },
    limparModelos() {
      geracaoModelos += 1;
      set({ modelos: [], buscandoModelos: false, erroModelos: null, modelosBaseUrl: null, modelosProvedor: null });
    },
  };
}
