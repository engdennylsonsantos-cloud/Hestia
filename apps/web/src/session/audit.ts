/**
 * Auditoria por sessão (D8): quem agiu (suplemento), em qual sessão, qual ação e se deu certo.
 *
 * Em memória e com teto curto: o log serve à tela do agente e à depuração, não é histórico do projeto. A entrada mais
 * antiga sai quando o teto é atingido. Nada aqui toca no projeto, no armazenamento do navegador ou no console.
 */

/** Teto do log (docs/ia/PLANO.md §5.2: auditoria por plugin+sessão+ação, em memória). */
export const AUDIT_LIMIT = 200;

export interface AuditEntry {
  /** Instante em milissegundos (`Date.now`). */
  readonly at: number;
  /** Sessão que agiu. */
  readonly sessionId: string;
  /** Suplemento de origem; `null` para a interface humana ou o bridge. */
  readonly pluginId: string | null;
  /** Rótulo curto da ação (`session.open`, `action.run`, `apply`...). */
  readonly action: string;
  readonly ok: boolean;
  /** Detalhe curto para depuração (nunca o token). */
  readonly detail?: string;
}

export type AuditListener = (entries: readonly AuditEntry[]) => void;

export interface AuditLog {
  record(entry: Omit<AuditEntry, 'at'> & { readonly at?: number }): AuditEntry;
  /** Entradas da sessão (ou todas), da mais antiga para a mais nova. */
  list(sessionId?: string): readonly AuditEntry[];
  /** Limpa a sessão, ou tudo. */
  clear(sessionId?: string): void;
  subscribe(listener: AuditListener): () => void;
}

/** Log em memória com teto; o mais antigo é descartado primeiro. */
export function createAuditLog(limit = AUDIT_LIMIT, now: () => number = () => Date.now()): AuditLog {
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`limite de auditoria inválido: ${limit}`);
  const entradas: AuditEntry[] = [];
  const ouvintes = new Set<AuditListener>();

  const avisar = (): void => {
    const copia = [...entradas];
    for (const ouvinte of ouvintes) ouvinte(copia);
  };

  return {
    record(entrada) {
      const completa: AuditEntry = { at: now(), ...entrada };
      entradas.push(completa);
      if (entradas.length > limit) entradas.splice(0, entradas.length - limit);
      avisar();
      return completa;
    },
    list(sessionId) {
      return sessionId === undefined ? [...entradas] : entradas.filter((e) => e.sessionId === sessionId);
    },
    clear(sessionId) {
      if (sessionId === undefined) entradas.length = 0;
      else {
        for (let i = entradas.length - 1; i >= 0; i--) {
          if (entradas[i]?.sessionId === sessionId) entradas.splice(i, 1);
        }
      }
      avisar();
    },
    subscribe(listener) {
      ouvintes.add(listener);
      return () => {
        ouvintes.delete(listener);
      };
    },
  };
}

/** Log único do app: a UI e o host de sessões leem o mesmo. */
export const agentAudit = createAuditLog();
