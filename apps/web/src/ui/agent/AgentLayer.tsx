import { useEffect, type ReactElement } from 'react';
import { agentUiEnabled, installAgentUi } from '../../session/store.ts';
import { AgentCursors } from './AgentCursors.tsx';
import { AgentSessions } from './AgentSessions.tsx';

/**
 * Camada do agente (`?agent=1`): cursores ghost sobre a vista + painel de sessões. Fora da flag não monta nada — o
 * usuário comum não ganha botão, painel nem sessão. Montar uma vez, dentro do contêiner posicionado da vista.
 */
export function AgentLayer(): ReactElement | null {
  const ativo = agentUiEnabled();
  useEffect(() => {
    if (ativo) installAgentUi();
  }, [ativo]);
  if (!ativo) return null;
  return (
    <>
      <AgentCursors />
      <AgentSessions />
    </>
  );
}
