import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import { FerramentasStatus } from '../../chat/FerramentasStatus.tsx';
import { lerParametrosConexaoDaUrl } from '../../chat/autoConnect.ts';
import { formatarData } from '../../chat/exportar.ts';
import { useChatI18n, type ChatStrings } from '../../chat/i18n.ts';
import { emAppDesktop } from '../../chat/nativo/portaTauri.ts';
import { bindChatAgent, useChat } from '../../chat/store.ts';
import type { ChatMessage, ChatRole } from '../../chat/types.ts';
import { agentClient, connectAgent, disconnectAgent, useAgentUi } from '../../session/store.ts';
import { AGENT_DEFAULT_PORT, AGENT_MIN_TOKEN } from '../../session/wsClient.ts';
import { Botao } from '../kit/index.ts';
import { ChatConfigForm } from './ChatConfigForm.tsx';
import { ChatConnect } from './ChatConnect.tsx';
import { ChatCritico } from './ChatCritico.tsx';
import { CartaoProposta, ControlesDeGravacao } from './ChatGravacao.tsx';
import { fixarIdentidade } from './ChatRuntime.tsx';
import { ChatSessoes } from './ChatSessoes.tsx';
import './chatPanel.css';

function rotuloRole(role: ChatRole, s: ChatStrings): string {
  if (role === 'system') return s.roleSystem;
  if (role === 'user') return s.roleUser;
  return s.roleAssistant;
}

function Mensagem({
  mensagem,
  ativo,
  s,
}: {
  readonly mensagem: ChatMessage;
  readonly ativo: boolean;
  readonly s: ChatStrings;
}): ReactElement {
  const minha = mensagem.role === 'user';
  const papel = rotuloRole(mensagem.role, s);
  return (
    <article
      aria-label={s.messageAt(papel, formatarData(mensagem.at))}
      className={`chat-msg ${minha ? 'chat-msg-user' : 'chat-msg-outro'}`}
    >
      <div className="chat-legenda">
        {papel} · {formatarData(mensagem.at)}
      </div>
      <div className="chat-msg-texto">{mensagem.text || (mensagem.role === 'assistant' && ativo ? '…' : ' ')}</div>
    </article>
  );
}

function conexoesIniciaisDaUrl(): { readonly port: string; readonly token: string } {
  if (typeof window === 'undefined') return { port: String(AGENT_DEFAULT_PORT), token: '' };
  const p = lerParametrosConexaoDaUrl(window.location.search, window.location.hostname);
  return {
    port: String(p.port ?? AGENT_DEFAULT_PORT),
    token: p.token ?? '',
  };
}

/** Painel único do assistente, docado na lateral direita da área de trabalho. */
export function ChatPanel(): ReactElement {
  const s = useChatI18n();
  const thread = useChat((st) => st.thread);
  const streaming = useChat((st) => st.streaming);
  const ferramentas = useChat((st) => st.tools);
  const erro = useChat((st) => st.error);
  const info = useChat((st) => st.info);
  const infoError = useChat((st) => st.infoError);
  const infoLoading = useChat((st) => st.infoLoading);
  const configOpen = useChat((st) => st.configOpen);
  const modoNativo = useChat((st) => st.modoNativo);
  const largura = useChat((st) => st.larguraPainel);
  const client = useAgentUi((st) => st.client);
  const [iniciais] = useState(conexoesIniciaisDaUrl);
  const [porta, setPorta] = useState(iniciais.port);
  const [token, setToken] = useState(iniciais.token);
  const [erroConexao, setErroConexao] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const listaRef = useRef<HTMLDivElement | null>(null);
  const entradaRef = useRef<HTMLTextAreaElement | null>(null);
  const portaRef = useRef<HTMLInputElement | null>(null);

  const desktop = emAppDesktop();
  const conectado = desktop ? modoNativo : client.status === 'ready';
  const ocupado = client.status === 'connecting' || client.status === 'pairing';
  const erroDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  useEffect(() => {
    if (conectado) entradaRef.current?.focus();
    else portaRef.current?.focus();
  }, [conectado]);

  useEffect(() => {
    const lista = listaRef.current;
    if (lista) lista.scrollTop = lista.scrollHeight;
  }, [thread, streaming]);

  const conectar = (): void => {
    setErroConexao(null);
    const numero = Number(porta);
    if (!Number.isInteger(numero) || numero < 1024 || numero > 65535) {
      setErroConexao(s.invalidPort);
      return;
    }
    if (token.trim().length < AGENT_MIN_TOKEN) {
      setErroConexao(s.shortToken(AGENT_MIN_TOKEN));
      return;
    }
    void connectAgent(numero, token)
      .then(() => bindChatAgent(agentClient()))
      .catch((e: unknown) => setErroConexao(erroDe(e)));
  };

  const enviar = (): void => {
    if (!thread || streaming || !conectado || !texto.trim()) return;
    const mensagem = texto;
    setTexto('');
    const id = fixarIdentidade();
    if (id !== useChat.getState().projectId) useChat.getState().renomearProjeto(id);
    void useChat.getState().send(mensagem);
  };

  const redimensionar = (e: ReactPointerEvent): void => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = largura;
    const onMove = (m: PointerEvent): void => useChat.getState().definirLarguraPainel(w0 - (m.clientX - x0), false);
    const onUp = (m: PointerEvent): void => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      useChat.getState().definirLarguraPainel(w0 - (m.clientX - x0), true);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };

  return (
    <aside
      id="chat-panel"
      role="complementary"
      aria-label={s.title}
      data-testid="chat-panel"
      className="chat-panel"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        if (configOpen) useChat.getState().closeConfig();
        else if (confirmando) setConfirmando(false);
        else useChat.getState().fecharPainel();
      }}
    >
      <div
        className="dock-split v right"
        role="separator"
        aria-orientation="vertical"
        aria-label={s.resizePanelAria}
        tabIndex={0}
        onPointerDown={redimensionar}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowLeft' ? 16 : e.key === 'ArrowRight' ? -16 : 0;
          if (d) useChat.getState().definirLarguraPainel(largura + d);
        }}
      />
      <header className="chat-head">
        <strong className="chat-head-title">{s.title}</strong>
        <span
          className="chat-legenda chat-head-status"
          title={conectado ? (info?.model || s.notConfiguredStatus) : client.message}
        >
          {conectado
            ? info?.configured
              ? s.configuredStatus(info.model || s.modelSelectLabel)
              : s.notConfiguredStatus
            : s.bridgeDisconnected}
        </span>
        <Botao
          variante="small"
          aria-label={s.configureProvider}
          ligado={configOpen}
          title={s.configureProviderTitle}
          onClick={() => {
            if (!conectado) {
              setErroConexao(s.connectBridgeFirst);
              return;
            }
            if (configOpen) useChat.getState().closeConfig();
            else useChat.getState().openConfig();
          }}
        >
          ⚙
        </Botao>
        <Botao variante="small" onClick={() => useChat.getState().fecharPainel()} aria-label={s.closeAssistant}>
          ×
        </Botao>
      </header>

      {!desktop && !conectado && (
        <ChatConnect
          porta={porta}
          token={token}
          ocupado={ocupado}
          mensagem={client.message}
          erro={erroConexao}
          portaRef={portaRef}
          onPorta={setPorta}
          onToken={setToken}
          onConectar={conectar}
          onLimparErro={() => setErroConexao(null)}
        />
      )}

      {conectado && (
        <div className="chat-sub">
          <span className="chat-legenda chat-grow">
            {infoLoading
              ? desktop
                ? s.consultingKeyring
                : s.consultingBridge
              : info?.host
                ? s.providerHost(info.host)
                : desktop
                  ? s.nativeReady
                  : ''}
          </span>
          {!desktop ? (
            <Botao
              variante="small"
              onClick={() => {
                disconnectAgent();
                bindChatAgent(null);
              }}
            >
              {s.disconnectBridge}
            </Botao>
          ) : null}
        </div>
      )}

      {conectado && configOpen && <ChatConfigForm />}

      {conectado && !configOpen && info && !info.configured && (
        <div role="status" className="chat-aviso">
          {desktop ? s.notConfiguredBannerNative : s.notConfiguredBannerBridge}
        </div>
      )}

      {conectado && <ChatSessoes conectado={conectado} />}

      {infoError ? (
        <div role="alert" className="chat-falha">
          {infoError}
        </div>
      ) : null}
      {erro ? (
        <div role="alert" className="chat-falha">
          {erro}
        </div>
      ) : null}

      <div ref={listaRef} role="log" aria-live="polite" aria-label={s.title} className="chat-log">
        {thread && thread.messages.length > 0 ? (
          thread.messages.map((m, i) => (
            <Mensagem key={m.id} mensagem={m} ativo={streaming && i === thread.messages.length - 1} s={s} />
          ))
        ) : (
          <div className="chat-legenda">{s.emptyThread}</div>
        )}
        <FerramentasStatus ferramentas={ferramentas} />
        {streaming && ferramentas.length === 0 ? <div className="chat-legenda-italico">{s.assistantTyping}</div> : null}
      </div>

      <ChatCritico />

      <CartaoProposta />

      <footer className="chat-foot">
        <div className="chat-legenda">{s.undoNotice}</div>
        <ControlesDeGravacao conectado={conectado} />
        <textarea
          ref={entradaRef}
          aria-label={s.inputLabel}
          rows={2}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            enviar();
          }}
          placeholder={s.inputPlaceholder}
          className="chat-input chat-textarea"
          disabled={!conectado}
        />
        <div className="chat-row">
          {streaming ? (
            <Botao variante="small" onClick={() => void useChat.getState().stop()}>
              {s.stop}
            </Botao>
          ) : (
            <Botao variante="primary" onClick={enviar} disabled={!conectado || !thread || !texto.trim()}>
              {s.send}
            </Botao>
          )}
          {confirmando ? (
            <>
              <span className="chat-legenda">{s.deleteSessionConfirm}</span>
              <Botao
                variante="danger"
                onClick={() => {
                  setConfirmando(false);
                  setTexto('');
                  void useChat.getState().clear();
                }}
              >
                {s.yesDelete}
              </Botao>
              <Botao variante="small" onClick={() => setConfirmando(false)}>
                {s.no}
              </Botao>
            </>
          ) : (
            <Botao
              variante="small"
              disabled={!thread || (thread.messages.length === 0 && !streaming)}
              onClick={() => setConfirmando(true)}
            >
              {s.deleteSession}
            </Botao>
          )}
          <div className="chat-push-right">
            <Botao variante="small" disabled={!thread || thread.messages.length === 0} onClick={() => useChat.getState().exportar()}>
              {s.exportMd}
            </Botao>
          </div>
        </div>
      </footer>
    </aside>
  );
}
