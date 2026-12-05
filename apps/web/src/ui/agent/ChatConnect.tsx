/** Formulário curto de conexão local (porta + senha do bridge). Extraído para o ChatPanel caber no limite. */

import type { CSSProperties, ReactElement, RefObject } from 'react';
import { AGENT_DEFAULT_PORT } from '../../session/wsClient.ts';

const campo: CSSProperties = {
  font: 'inherit',
  fontSize: 11,
  padding: '4px 6px',
  border: '1px solid var(--line, #c9c9c9)',
  borderRadius: 4,
  background: 'var(--sheet, #fff)',
  color: 'inherit',
  minWidth: 0,
};
const botao: CSSProperties = { ...campo, padding: '4px 9px', cursor: 'pointer' };
const legenda: CSSProperties = { fontSize: 10, opacity: 0.75 };
const falha: CSSProperties = { fontSize: 11, color: '#b53a2a' };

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
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onConectar();
      }}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '8px 10px', borderBottom: '1px solid var(--line, #e4e4e4)' }}
    >
      <div style={{ flexBasis: '100%', ...legenda }}>
        <strong>1) Conexão local:</strong> conecte o bridge (o app não abre porta). O token abaixo é a
        <em> senha local do bridge</em> — <strong>não</strong> é a chave da IA; a chave vai no ⚙.
      </div>
      <input
        aria-label="Porta do bridge"
        value={porta}
        onChange={(e) => onPorta(e.target.value)}
        inputMode="numeric"
        ref={portaRef}
        style={{ ...campo, width: 62 }}
      />
      <input
        aria-label="Token do bridge (senha local)"
        value={token}
        onChange={(e) => onToken(e.target.value)}
        type="password"
        autoComplete="off"
        placeholder="senha local do bridge"
        style={{ ...campo, flex: 1 }}
      />
      <button type="submit" style={botao} disabled={ocupado}>
        {ocupado ? 'Conectando…' : 'Conectar'}
      </button>
      {import.meta.env.DEV ? (
        <button
          type="button"
          style={{ ...botao, border: 'none', background: 'transparent', textDecoration: 'underline', padding: '4px 2px' }}
          onClick={() => {
            onPorta(String(AGENT_DEFAULT_PORT));
            onToken('dev-local-hestia-token');
            onLimparErro();
          }}
        >
          usar token de desenvolvimento
        </button>
      ) : null}
      <div style={{ flexBasis: '100%', ...legenda }}>{mensagem}</div>
      {erro ? (
        <div role="alert" style={{ flexBasis: '100%', ...falha }}>
          {erro}
        </div>
      ) : null}
    </form>
  );
}
