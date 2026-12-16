import type { ReactElement } from 'react';
import { formatarData } from '../../chat/exportar.ts';
import { useChatI18n } from '../../chat/i18n.ts';
import { useChat } from '../../chat/store.ts';
import { Botao, ListaSuspensa, type OpcaoSeletor } from '../kit/index.ts';

/*
 * Sessões (conversas) DO PROJETO ABERTO: seletor + "Nova sessão".
 */

export function ChatSessoes({ conectado }: { readonly conectado: boolean }): ReactElement {
  const s = useChatI18n();
  const sessoes = useChat((st) => st.sessoes);
  const thread = useChat((st) => st.thread);
  const aberta = thread?.id ?? '';
  const vazia = !thread || thread.messages.length === 0;
  const opcoes: OpcaoSeletor[] = [
    ...(vazia ? [{ valor: aberta, rotulo: s.newSessionOption }] : []),
    ...sessoes.map((item) => ({ valor: item.id, rotulo: `${item.title} · ${formatarData(item.updatedAt)}` })),
  ];
  return (
    <div className="chat-sessoes">
      <div className="chat-grow">
        <ListaSuspensa
          ariaLabel={s.sessionsLabel}
          value={aberta}
          opcoes={opcoes}
          onChange={(id) => void useChat.getState().abrirSessao(id)}
          className="chat-lista-ctl"
        />
      </div>
      <Botao
        variante="small"
        onClick={() => void useChat.getState().novaSessao()}
        disabled={!conectado || vazia}
        title={vazia ? s.newSessionEmptyHint : s.newSessionHint}
      >
        {s.newSessionButton}
      </Botao>
    </div>
  );
}
