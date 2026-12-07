/** Formulário de conexão local (porta + senha do bridge) — usado apenas no navegador / desenvolvimento. */

import type { ReactElement, RefObject } from 'react';
import { useChatI18n } from '../../chat/i18n.ts';
import { AGENT_DEFAULT_PORT } from '../../session/wsClient.ts';
import { Botao } from '../kit/index.ts';

export interface ChatConnectProps {
  readonly porta: string;
  readonly token: string;
  readonly ocupado: boolean;
  readonly mensagem: string;
  readonly erro: string | null;
  readonly portaRef: RefObject<HTMLInputElement | null>;
  readonly onPorta: (valor: string) => void;
  readonly onToken: (valor: string) => void;
  readonly onConectar: () => void;
  readonly onLimparErro: () => void;
}

export function ChatConnect({
  porta,
  token,
  ocupado,
  mensagem,
  erro,
  portaRef,
  onPorta,
  onToken,
  onConectar,
  onLimparErro,
}: ChatConnectProps): ReactElement {
  const s = useChatI18n();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onConectar();
      }}
      className="chat-connect"
    >
      <div className="chat-connect-full chat-legenda">
        <strong>{s.connectTitle}</strong> {s.connectBody}
      </div>
      <input
        aria-label={s.bridgePortLabel}
        value={porta}
        onChange={(e) => onPorta(e.target.value)}
        inputMode="numeric"
        ref={portaRef}
        className="chat-input chat-input-porta"
      />
      <input
        aria-label={s.bridgeTokenLabel}
        value={token}
        onChange={(e) => onToken(e.target.value)}
        type="password"
        autoComplete="off"
        placeholder={s.bridgeTokenPlaceholder}
        className="chat-input chat-grow"
      />
      <Botao type="submit" variante="small" disabled={ocupado}>
        {ocupado ? s.connectingButton : s.connectButton}
      </Botao>
      {import.meta.env.DEV ? (
        <button
          type="button"
          className="chat-link"
          onClick={() => {
            onPorta(String(AGENT_DEFAULT_PORT));
            onToken('dev-local-hestia-token');
            onLimparErro();
          }}
        >
          {s.useDevToken}
        </button>
      ) : null}
      <div className="chat-connect-full chat-legenda">{mensagem}</div>
      {erro ? (
        <div role="alert" className="chat-connect-full chat-falha-inline">
          {erro}
        </div>
      ) : null}
    </form>
  );
}
