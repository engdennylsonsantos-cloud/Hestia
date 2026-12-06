/**
 * Política de gravação do chat: "Confirmar antes de aplicar" e agrupamento do pedido em UM passo de desfazer.
 *
 * Ligado (padrão), a primeira gravação de um pedido pausa e manda ao painel um cartão (`proposal`) com Aplicar/Descartar;
 * a decisão vale para o pedido inteiro (os passos seguintes dependem dos anteriores, então não dá para aprovar um a um):
 * Aplicar libera o resto do pedido, Descartar bloqueia as próximas gravações dele. Desligado, grava direto. Em ambos os
 * casos todos os lotes do pedido levam o mesmo `group` e o app os junta num único passo de Desfazer.
 */

import { randomBytes } from 'node:crypto';
import type { ChatEvent } from '../../../packages/action-api/src/chat.ts';
import type { ChatToolContext } from './chatTools.ts';

/** Quanto tempo o cartão espera o humano; passado isso conta como Descartar. */
export const PROPOSTA_TIMEOUT_MS = 5 * 60_000;

interface Pendente {
  readonly threadId: string;
  readonly resolve: (aplicar: boolean) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export class PoliticaDeGravacao {
  private confirmar = true;
  private readonly pendentes = new Map<string, Pendente>();
  private seq = 0;
  private readonly instancia = randomBytes(4).toString('hex');

  get confirmarAntes(): boolean {
    return this.confirmar;
  }

  definirConfirmarAntes(valor: boolean): void {
    this.confirmar = valor;
  }

  /** Contexto de UM pedido (um `chat.send`): grupo de desfazer + cartão de confirmação. */
  contexto(threadId: string, emit: (event: ChatEvent) => void, signal: AbortSignal): ChatToolContext {
    this.seq += 1;
    const group = `chat_${this.instancia}_${this.seq}`;
    // Decisão do pedido: undefined = ainda não perguntou. A política vale NO MOMENTO da primeira gravação.
    let decisao: boolean | undefined;
    let aplicados = 0;
    return {
      group,
      aoAplicar: () => {
        aplicados += 1;
        emit({ type: 'applied', threadId, count: aplicados });
      },
      permitir: async (proposta) => {
        if (!this.confirmar) return true;
        if (decisao !== undefined) return decisao;
        const proposalId = `prop_${this.instancia}_${++this.seq}`;
        decisao = await new Promise<boolean>((resolve) => {
          const concluir = (aplicar: boolean): void => {
            clearTimeout(timer);
            signal.removeEventListener('abort', aoAbortar);
            this.pendentes.delete(proposalId);
            resolve(aplicar);
          };
          const aoAbortar = (): void => concluir(false);
          const timer = setTimeout(() => concluir(false), PROPOSTA_TIMEOUT_MS);
          this.pendentes.set(proposalId, { threadId, resolve: concluir, timer });
          signal.addEventListener('abort', aoAbortar, { once: true });
          emit({ type: 'proposal', threadId, proposalId, title: proposta.title, summary: proposta.summary });
        });
        return decisao;
      },
    };
  }

  /** Decisão do humano no cartão (`chat.decide`). `false` se a proposta já não existe (expirou/foi cancelada). */
  decidir(proposalId: string, aplicar: boolean): boolean {
    const pendente = this.pendentes.get(proposalId);
    if (!pendente) return false;
    pendente.resolve(aplicar);
    return true;
  }

  /** Cancela as propostas de uma conversa (parar/trocar de provedor): contam como Descartar. */
  cancelar(threadId: string): void {
    for (const pendente of [...this.pendentes.values()]) {
      if (pendente.threadId === threadId) pendente.resolve(false);
    }
  }
}
