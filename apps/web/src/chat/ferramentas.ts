/**
 * Ferramentas que o assistente executa durante uma resposta.
 *
 * O bridge emite `chat.event` do tipo `tool` a cada chamada (`hestia_query`, `hestia_schema`, `hestia_action`,
 * `hestia_capture`). Aqui fica a lista transiente: só a resposta atual, no máximo `MAX_FERRAMENTAS`, sem persistir.
 * `detail` é o contexto livre do bridge (ex.: a ação `parede.criar`); os rótulos abaixo só o formatam.
 */

import type { ChatEvent } from './types.ts';

export type FerramentaStatus = 'running' | 'done' | 'error';

export interface FerramentaChat {
  readonly callId: string;
  readonly name: string;
  readonly status: FerramentaStatus;
  readonly detail?: string;
  /** Milissegundos desde a época (quando o bridge relatou o estado). */
  readonly at: number;
}

/** Evento `tool` já validado pelo transporte. */
export type FerramentaEvento = Extract<ChatEvent, { type: 'tool' }>;

/** Teto da lista transiente; o painel mostra só as últimas. */
export const MAX_FERRAMENTAS = 20;

const LIMITE_NOME = 80;
const LIMITE_DETALHE = 200;
const LIMITE_CALL_ID = 128;

/** Frases do "o que está rodando" por ferramenta; o resto cai no nome cru. */
const ANDAMENTO: Readonly<Record<string, string>> = {
  hestia_query: 'consultando o projeto…',
  hestia_schema: 'lendo o esquema do projeto…',
  hestia_capture: 'capturando a seleção…',
};

/** Adiciona ou atualiza (pelo `callId`) mantendo só as `MAX_FERRAMENTAS` mais recentes. */
export function aplicarFerramenta(
  atuais: readonly FerramentaChat[],
  evento: FerramentaEvento,
  at: number,
): readonly FerramentaChat[] {
  const nome = evento.name.trim().slice(0, LIMITE_NOME) || 'ferramenta';
  const detalhe = evento.detail?.trim().slice(0, LIMITE_DETALHE);
  const callId = evento.callId.trim().slice(0, LIMITE_CALL_ID) || `${nome}-${at}`;
  const item: FerramentaChat = {
    callId,
    name: nome,
    status: evento.status,
    at,
    ...(detalhe ? { detail: detalhe } : {}),
  };
  if (!atuais.some((f) => f.callId === callId)) return [...atuais, item].slice(-MAX_FERRAMENTAS);
  return atuais.map((f) => (f.callId === callId ? item : f));
}

const alvo = (f: FerramentaChat): string => (f.name === 'hestia_action' ? f.detail?.trim() || 'uma ação' : f.name);

/**
 * Linha discreta do painel: `🛠 consultando o projeto…`, `✓ parede.criar` ou `x parede.criar: <detalhe>`.
 * Em `hestia_action` o `detail` é a ação (usado como alvo); nas demais ele complementa o erro.
 */
export function rotuloFerramenta(f: FerramentaChat): string {
  if (f.status === 'running') {
    if (f.name === 'hestia_action') return `🛠 aplicando ${alvo(f)}…`;
    return `🛠 ${ANDAMENTO[f.name] ?? `executando ${f.name}…`}`;
  }
  if (f.status === 'done') return `✓ ${alvo(f)}`;
  const detalhe = f.name === 'hestia_action' ? '' : f.detail ? `: ${f.detail}` : '';
  return `x ${alvo(f)}${detalhe}`;
}
