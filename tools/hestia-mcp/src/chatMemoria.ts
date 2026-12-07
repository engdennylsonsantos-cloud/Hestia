/**
 * Memória dos ids que a IA criou, por conversa.
 *
 * O app só guarda o texto das mensagens: os resultados das ferramentas (onde vêm os ids `w_…`, `lv_…`) não voltam no
 * histórico, então no pedido seguinte o modelo "esquece" o que criou e precisa adivinhar/consultar de novo. O bridge
 * lembra, na memória do processo, os ids devolvidos por ações APLICADAS e os repõe como um lembrete no prompt do sistema.
 */

import type { ChatToolOutcome } from './chatTools.ts';

/** Teto de ids lembrados por conversa (os mais recentes ficam). */
export const MEMORIA_MAX_IDS = 120;
/** Teto de conversas lembradas pelo processo. */
const MEMORIA_MAX_CONVERSAS = 50;

const ID = /^[a-z]{1,6}_[A-Za-z0-9_-]{1,40}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function coletarIds(valor: unknown, saida: Set<string>, nivel = 0): void {
  if (nivel > 6 || saida.size > 400) return;
  if (typeof valor === 'string') {
    if (ID.test(valor)) saida.add(valor);
  } else if (Array.isArray(valor)) {
    for (const item of valor) coletarIds(item, saida, nivel + 1);
  } else if (isRecord(valor)) {
    for (const item of Object.values(valor)) coletarIds(item, saida, nivel + 1);
  }
}

interface Entrada {
  readonly acao: string;
  readonly ids: readonly string[];
}

export class MemoriaDeIds {
  private readonly porConversa = new Map<string, Entrada[]>();

  /** Registra o que uma ferramenta aplicou; consultas, ensaios e erros não entram. */
  registrar(threadId: string, ferramenta: string, saida: ChatToolOutcome): void {
    if (ferramenta !== 'hestia_action' || !isRecord(saida.result) || saida.result.applied !== true) return;
    const ids = new Set<string>();
    coletarIds(saida.result.result, ids);
    if (ids.size === 0) return;
    const acao = typeof saida.result.id === 'string' ? saida.result.id : 'ação';
    const lista = this.porConversa.get(threadId) ?? [];
    lista.push({ acao, ids: [...ids] });
    // Mantém só os ids mais recentes.
    let total = lista.reduce((n, e) => n + e.ids.length, 0);
    while (total > MEMORIA_MAX_IDS && lista.length > 1) total -= lista.shift()?.ids.length ?? 0;
    this.porConversa.delete(threadId);
    this.porConversa.set(threadId, lista);
    if (this.porConversa.size > MEMORIA_MAX_CONVERSAS) {
      const primeira = this.porConversa.keys().next().value;
      if (primeira !== undefined) this.porConversa.delete(primeira);
    }
  }

  /** Lembrete para o prompt do sistema (vazio quando não há nada). */
  lembrete(threadId: string): string {
    const lista = this.porConversa.get(threadId);
    if (!lista || lista.length === 0) return '';
    const linhas = lista.map((e) => `- ${e.acao}: ${e.ids.join(', ')}`);
    return (
      '\n\nIds dos elementos que VOCÊ criou nesta conversa (use-os em hostId/ids sem consultar de novo, ' +
      'a menos que o usuário tenha mudado o projeto):\n' +
      linhas.join('\n')
    );
  }

  esquecer(threadId: string): void {
    this.porConversa.delete(threadId);
  }
}
