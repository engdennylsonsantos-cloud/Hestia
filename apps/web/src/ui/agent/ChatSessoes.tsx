import type { CSSProperties, ReactElement } from 'react';
import { useChat } from '../../chat/store.ts';
import { formatarData } from '../../chat/exportar.ts';

/*
 * Sessões (conversas) DO PROJETO ABERTO: seletor + "Nova sessão". A lista vem só do que está guardado para este
 * projeto (o store filtra por `projectId`); sessão vazia não entra na lista até a primeira mensagem.
 */

const botao: CSSProperties = {
  font: 'inherit',
  fontSize: 11,
  padding: '4px 9px',
  border: '1px solid var(--line, #c9c9c9)',
  borderRadius: 4,
  background: 'var(--sheet, #fff)',
  color: 'inherit',
  cursor: 'pointer',
};

export function ChatSessoes({ conectado }: { readonly conectado: boolean }): ReactElement {
  const sessoes = useChat((s) => s.sessoes);
  const thread = useChat((s) => s.thread);
  const aberta = thread?.id ?? '';
  const vazia = !thread || thread.messages.length === 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid var(--line, #e4e4e4)' }}>
      <select
        aria-label="Sessões deste projeto"
        value={aberta}
        onChange={(e) => void useChat.getState().abrirSessao(e.target.value)}
        style={{ ...botao, flex: 1, minWidth: 0 }}
      >
        {vazia ? <option value={aberta}>Nova sessão</option> : null}
        {sessoes.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title} · {formatarData(s.updatedAt)}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => void useChat.getState().novaSessao()}
        disabled={!conectado || vazia}
        title={vazia ? 'Esta sessão ainda está vazia' : 'Começar uma conversa nova neste projeto (a atual fica guardada)'}
        style={botao}
      >
        Nova sessão
      </button>
    </div>
  );
}
