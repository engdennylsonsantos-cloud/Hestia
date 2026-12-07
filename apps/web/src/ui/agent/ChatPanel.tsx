import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { newId, pluginProjectUid } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { agentClient, connectAgent, disconnectAgent, useAgentUi } from '../../session/store.ts';
import { AGENT_DEFAULT_PORT, AGENT_MIN_TOKEN } from '../../session/wsClient.ts';
import { bindChatAgent, useChat } from '../../chat/store.ts';
import { criarAutoConexao } from '../../chat/autoConnect.ts';
import { FerramentasStatus } from '../../chat/FerramentasStatus.tsx';
import { useChatI18n, type ChatStrings } from '../../chat/i18n.ts';
import { emAppDesktop } from '../../chat/nativo/portaTauri.ts';
import { criarTransporteNativo } from '../../chat/nativo/transporteNativo.ts';
import { ChatConfigForm } from './ChatConfigForm.tsx';
import { CartaoProposta, ControlesDeGravacao } from './ChatGravacao.tsx';
import { formatarData } from '../../chat/exportar.ts';
import { ChatConnect } from './ChatConnect.tsx';
import { ChatSessoes } from './ChatSessoes.tsx';
import { identidadeDoProjeto } from '../../chat/identidade.ts';
import type { ChatMessage, ChatRole } from '../../chat/types.ts';
import { Botao } from '../kit/index.ts';
import './chatPanel.css';

function rotuloRole(role: ChatRole, s: ChatStrings): string {
  if (role === 'system') return s.roleSystem;
  if (role === 'user') return s.roleUser;
  return s.roleAssistant;
}

function Mensagem({ mensagem, s }: { readonly mensagem: ChatMessage; readonly s: ChatStrings }): ReactElement {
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
      <div className="chat-msg-texto">{mensagem.text || (mensagem.role === 'assistant' ? '…' : ' ')}</div>
    </article>
  );
}

const PAGINA = newId('pg');

function identidadeAtual(): string {
  const projeto = editor.project;
  return identidadeDoProjeto(
    { pasta: editor.pastaNaBiblioteca, uid: projeto ? pluginProjectUid(projeto) : undefined, geracao: editor.geracaoDoProjeto },
    PAGINA,
  ).id;
}

function useIdentidadeDoProjeto(): string {
  return useSyncExternalStore(
    (cb) => {
      const a = editor.assinarIdentidade(cb);
      const b = editor.store.subscribe(cb);
      return () => {
        a();
        b();
      };
    },
    identidadeAtual,
  );
}

function fixarIdentidade(): string {
  const projeto = editor.project;
  if (projeto && !editor.pastaNaBiblioteca && !pluginProjectUid(projeto)) {
    editor.store.exec({ type: 'ensurePluginProjectUid', uid: newId('prj') });
  }
  return identidadeAtual();
}

let autoConexaoTentada = false;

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
  const client = useAgentUi((st) => st.client);
  const [aberto, setAberto] = useState(false);
  const [porta, setPorta] = useState(String(AGENT_DEFAULT_PORT));
  const [token, setToken] = useState('');
  const [erroConexao, setErroConexao] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const listaRef = useRef<HTMLDivElement | null>(null);
  const entradaRef = useRef<HTMLTextAreaElement | null>(null);
  const portaRef = useRef<HTMLInputElement | null>(null);
  const autoConexao = useRef<ReturnType<typeof criarAutoConexao> | null>(null);
  const projectId = useIdentidadeDoProjeto();
  const anterior = useRef<{ readonly id: string; readonly geracao: number } | null>(null);

  const desktop = emAppDesktop();
  const conectado = desktop ? modoNativo : client.status === 'ready';
  const ocupado = client.status === 'connecting' || client.status === 'pairing';
  const erroDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  if (!autoConexao.current && !desktop) {
    autoConexao.current = criarAutoConexao({
      conectar: (port, tok) => connectAgent(port, tok),
      preencher: (alvo) => {
        setPorta(String(alvo.port));
        setToken(alvo.token);
      },
      jaConectado: () => agentClient()?.state.status === 'ready',
    });
  }

  useEffect(() => {
    if (desktop) {
      useChat.getState().setTransport(criarTransporteNativo());
      return () => useChat.getState().setTransport(null);
    }
    return undefined;
  }, [desktop]);

  useEffect(() => {
    if (desktop || typeof window === 'undefined' || autoConexaoTentada) return;
    autoConexaoTentada = true;
    const params = new URLSearchParams(window.location.search);
    const search = params.get('token')
      ? window.location.search
      : import.meta.env.DEV
        ? `?token=dev-local-hestia-token&port=${AGENT_DEFAULT_PORT}`
        : window.location.search;
    void autoConexao.current?.(search, window.location.hostname).catch((e: unknown) => setErroConexao(erroDe(e)));
  }, [desktop]);

  useEffect(() => {
    const geracao = editor.geracaoDoProjeto;
    const ant = anterior.current;
    anterior.current = { id: projectId, geracao };
    const chat = useChat.getState();
    if (ant && ant.geracao === geracao && chat.projectId === ant.id && chat.thread && chat.thread.messages.length > 0) {
      chat.renomearProjeto(projectId);
      return;
    }
    void chat.load(projectId);
  }, [projectId]);

  useEffect(() => {
    document.body.classList.toggle('chat-aberto', aberto);
    return () => document.body.classList.remove('chat-aberto');
  }, [aberto]);

  useEffect(() => {
    if (desktop) return undefined;
    bindChatAgent(client.status === 'ready' ? agentClient() : null);
    return () => bindChatAgent(null);
  }, [desktop, client.status]);

  useEffect(() => {
    if (!aberto) return;
    if (conectado) entradaRef.current?.focus();
    else portaRef.current?.focus();
  }, [aberto, conectado]);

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

  const abrirPainel = (): void => {
    setAberto(true);
    if (useChat.getState().info?.configured === false) useChat.getState().openConfig();
  };

  const enviar = (): void => {
    if (!thread || streaming || !conectado || !texto.trim()) return;
    const mensagem = texto;
    setTexto('');
    const id = fixarIdentidade();
    if (id !== useChat.getState().projectId) useChat.getState().renomearProjeto(id);
    anterior.current = { id, geracao: editor.geracaoDoProjeto };
    void useChat.getState().send(mensagem);
  };

  if (!aberto) {
    return (
      <div className="chat-fab">
        <Botao variante="secondary" onClick={abrirPainel} aria-expanded={false} aria-label={s.openAssistant}>
          {s.title}
          {streaming ? ' •' : ''}
        </Botao>
      </div>
    );
  }

  return (
    <aside
      role="complementary"
      aria-label={s.title}
      data-testid="chat-panel"
      className="chat-panel"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        if (configOpen) useChat.getState().closeConfig();
        else if (confirmando) setConfirmando(false);
        else setAberto(false);
      }}
    >
      <header className="chat-head">
        <strong className="chat-head-title">{s.title}</strong>
        <span className="chat-legenda" title={desktop ? s.nativeReady : client.message}>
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
        <Botao variante="small" onClick={() => setAberto(false)} aria-label={s.closeAssistant}>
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
          thread.messages.map((m) => <Mensagem key={m.id} mensagem={m} s={s} />)
        ) : (
          <div className="chat-legenda">{s.emptyThread}</div>
        )}
        <FerramentasStatus ferramentas={ferramentas} />
        {streaming && ferramentas.length === 0 ? <div className="chat-legenda-italico">{s.assistantTyping}</div> : null}
      </div>

      <CartaoProposta />

      <footer className="chat-foot">
        <div className="chat-legenda">{s.undoNotice}</div>
        <ControlesDeGravacao conectado={conectado} />
        <textarea
          ref={entradaRef}
          aria-label={s.inputLabel}
          rows={3}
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
