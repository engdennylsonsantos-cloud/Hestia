/**
 * Catálogo de modelos do provedor para o `<datalist>` do painel.
 *
 * O bridge já normaliza a resposta de `GET /models`; aqui só se valida o que chega pelo WS (id texto, sem duplicatas,
 * teto) e se ordena. O filtro conforme o humano digita é nativo do `<datalist>` — não há busca por prefixo no app.
 */

import type { ChatModel } from './types.ts';

/** Mesmo teto do bridge: catálogo maior que isso não cabe no seletor. */
export const MAX_MODELOS = 500;
const MAX_ID = 200;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const comparar = (a: ChatModel, b: ChatModel): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Itens inválidos são descartados (nunca derrubam o painel); ids repetidos ficam com o primeiro dono informado. */
export function normalizarModelos(itens: readonly unknown[]): ChatModel[] {
  const porId = new Map<string, ChatModel>();
  for (const item of itens) {
    if (!isRecord(item) || typeof item.id !== 'string') continue;
    const id = item.id.trim().slice(0, MAX_ID);
    if (!id) continue;
    const dono = typeof item.ownedBy === 'string' ? item.ownedBy.trim().slice(0, MAX_ID) : '';
    if (porId.get(id)?.ownedBy !== undefined) continue;
    porId.set(id, dono ? { id, ownedBy: dono } : { id });
  }
  return [...porId.values()].sort(comparar).slice(0, MAX_MODELOS);
}

/** Texto da contagem exibida ao lado do botão. */
export function contarModelos(total: number): string {
  return `${total} ${total === 1 ? 'modelo' : 'modelos'}`;
}
