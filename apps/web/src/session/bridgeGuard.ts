/**
 * Guarda de permissões do RPC bridge→app (docs/ia/PLANO.md D8).
 *
 * O bridge é um cliente pareado, mas NÃO é dono do app: só pode usar os métodos do contrato do agente e só nas sessões
 * que ELE abriu por esta conexão. Sem a guarda, um pedido com `sessionId` de um suplemento atribuiria ações e
 * gravações à sessão do plugin (burlando as permissões dele), e `pluginId` no pedido falsificaria a auditoria.
 *
 * A guarda também sabe quais sessões pertencem à conexão: ao cair o WS elas são fechadas (sem sessão-fantasma).
 */

import { ActionError } from '@hestia/action-api';
import type { SessionService } from './host.ts';

/** Métodos que o bridge pode chamar. Qualquer outro (inclusive RPCs que o app registre para si) é recusado. */
export const BRIDGE_RPC_ALLOWED: ReadonlySet<string> = new Set([
  'session.open',
  'session.close',
  'session.list',
  'session.info',
  'session.cursor',
  'session.selection',
  'session.view',
  'session.lock',
  'session.follow',
  'session.stop',
  'schema.list',
  'schema.describe',
  'action',
  'apply',
  'query',
  'capture',
  'selection',
  'cursor',
  'undo',
]);

/** Métodos que não carregam sessão própria (catálogo, captura, kill switch, seguir). */
const SEM_SESSAO = new Set(['session.list', 'session.stop', 'session.follow', 'schema.list', 'schema.describe', 'capture']);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface BridgeGuard {
  /** Despacha o pedido do bridge depois de conferir método e sessão. */
  serve(method: string, params: Readonly<Record<string, unknown>>): Promise<unknown>;
  /** Fecha as sessões abertas por esta conexão (queda/desconexão). Idempotente. */
  closeAll(): void;
  readonly owned: () => readonly string[];
}

export function createBridgeGuard(service: Pick<SessionService, 'rpc' | 'close' | 'list'>): BridgeGuard {
  const proprias = new Set<string>();

  const idAberto = (resultado: unknown): string | null =>
    isRecord(resultado) && typeof resultado.id === 'string' ? resultado.id : null;

  return {
    owned: () => [...proprias],
    closeAll() {
      for (const id of [...proprias]) {
        proprias.delete(id);
        try {
          service.close(id);
        } catch {
          // Já fechada (kill switch, outro caminho): nada a fazer.
        }
      }
    },
    async serve(method, params) {
      if (!BRIDGE_RPC_ALLOWED.has(method)) {
        throw new ActionError('forbidden', `o bridge não tem permissão para "${method.slice(0, 64)}"`);
      }
      // O bridge nunca fala em nome de um suplemento: a auditoria e as permissões do plugin não são dele.
      const pedido: Record<string, unknown> = { ...params };
      delete pedido.pluginId;
      if (method !== 'session.open' && !SEM_SESSAO.has(method)) {
        const informado = pedido.sessionId;
        if (informado === undefined && method !== 'session.close' && method !== 'session.info') {
          // Sem sessionId: usa a única sessão do bridge (nunca "a única aberta no app", que pode ser de outro).
          if (proprias.size === 1) pedido.sessionId = [...proprias][0];
          else if (proprias.size === 0) {
            throw new ActionError('not_found', 'nenhuma sessão do bridge aberta: chame "session.open" antes');
          } else {
            throw new ActionError('invalid_params', `"sessionId" é obrigatório (${proprias.size} sessões do bridge)`);
          }
        } else if (typeof pedido.sessionId !== 'string' || !proprias.has(pedido.sessionId)) {
          throw new ActionError('forbidden', 'a sessão informada não foi aberta por este bridge');
        }
      }
      const resultado = await service.rpc(method, pedido);
      if (method === 'session.open') {
        const id = idAberto(resultado);
        if (id) proprias.add(id);
      } else if (method === 'session.close' && typeof pedido.sessionId === 'string') {
        proprias.delete(pedido.sessionId);
      } else if (method === 'session.stop') {
        proprias.clear();
      }
      return resultado;
    },
  };
}
