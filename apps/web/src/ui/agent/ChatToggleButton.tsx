import type { ReactElement } from 'react';
import { useChatI18n } from '../../chat/i18n.ts';
import { useChat } from '../../chat/store.ts';
import { renderViewAtiva } from '../../editor/renderView.ts';
import { useUi } from '../../editor/state.ts';
import { Botao } from '../kit/index.ts';

/** Botão único na barra de título para abrir/fechar o painel lateral do assistente (sem botão flutuante). */
export function ChatToggleButton(): ReactElement | null {
  const s = useChatI18n();
  const renderAtivo = useUi((st) => renderViewAtiva(st));
  const aberto = useChat((st) => st.painelAberto);
  const streaming = useChat((st) => st.streaming);
  if (renderAtivo) return null;
  return (
    <div className="chat-toggle-wrap">
      <Botao
        variante="small"
        ligado={aberto}
        aria-expanded={aberto}
        aria-controls="chat-panel"
        aria-label={aberto ? s.closeAssistant : s.openAssistant}
        title={aberto ? s.closeAssistant : s.openAssistant}
        onClick={() => useChat.getState().alternarPainel()}
      >
        {s.title}
        {streaming ? ' •' : ''}
      </Botao>
    </div>
  );
}
