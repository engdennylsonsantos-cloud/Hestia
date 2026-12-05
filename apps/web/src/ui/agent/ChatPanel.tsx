import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { pluginProjectUid } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { agentClient, connectAgent, disconnectAgent, useAgentUi } from '../../session/store.ts';
import { AGENT_DEFAULT_PORT, AGENT_MIN_TOKEN } from '../../session/wsClient.ts';
import { bindChatAgent, useChat } from '../../chat/store.ts';
import { criarAutoConexao } from '../../chat/autoConnect.ts';
import { FerramentasStatus } from '../../chat/FerramentasStatus.tsx';
import { PROVEDORES, presetDe, presetParaBaseUrl, type ProvedorId } from '../../chat/presets.ts';
import { CampoModelo } from '../../chat/CampoModelo.tsx';
import { formatarData } from '../../chat/exportar.ts';
import { ChatConnect } from './ChatConnect.tsx';
import type { ChatMessage, ChatRole } from '../../chat/types.ts';

/*
 * Painel do chat nativo (host-owned). O app desenha e guarda a conversa; o bridge (`tools/hestia-mcp`) fala com o
 * modelo. Texto simples, sem HTML/markdown: `white-space: pre-wrap` preserva as quebras e o React escapa o resto.
 *
 * O provedor é configurado AQUI (`chat.configure`): o launcher pode abrir o app com `?agent=1&token=…&port=…` e o
 * painel conecta sozinho em loopback. A chave vai uma vez ao bridge e não é persistida; URL base e modelo são lembrados.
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

const legenda: CSSProperties = { fontSize: 10, opacity: 0.7 };
const aviso: CSSProperties = { fontSize: 11, padding: '6px 8px', border: '1px solid #d9b44a', borderRadius: 4, background: '#fff8e1' };
const falha: CSSProperties = { fontSize: 11, color: '#b53a2a' };

const ROTULO: Record<ChatRole, string> = { system: 'Sistema', user: 'Você', assistant: 'Assistente' };

function Mensagem({ mensagem }: { readonly mensagem: ChatMessage }): ReactElement {
  const minha = mensagem.role === 'user';
  return (
    <article
      aria-label={`${ROTULO[mensagem.role]} em ${formatarData(mensagem.at)}`}
      style={{
        alignSelf: minha ? 'flex-end' : 'flex-start',
        maxWidth: '92%',
        padding: '5px 8px',
        borderRadius: 6,
        background: minha ? 'var(--accent-soft, #e8f0fe)' : 'var(--panel, #f4f4f4)',
        border: '1px solid var(--line, #dcdcdc)',
      }}
    >
      <div style={legenda}>
        {ROTULO[mensagem.role]} · {formatarData(mensagem.at)}
      </div>
      <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.4 }}>
        {mensagem.text || (mensagem.role === 'assistant' ? '…' : ' ')}
      </div>
    </article>
  );
}

/** Id estável por projeto (a chave da thread). Não grava nada no projeto: só lê o uid quando existe. */
function idDoProjeto(): string {
  const projeto = editor.project;
  const uid = projeto ? pluginProjectUid(projeto) : null;
  return editor.pastaNaBiblioteca ?? uid ?? `projeto:${projeto?.name ?? 'sem-titulo'}`;
}

/** Campos do wizard: retomam base/model lembrados ou começam no primeiro preset. */
function provedorInicial(): { id: ProvedorId; baseUrl: string; model: string } {
  const { configBaseUrl, configModel } = useChat.getState();
  if (configBaseUrl) return { id: presetParaBaseUrl(configBaseUrl), baseUrl: configBaseUrl, model: configModel };
  const primeiro = presetDe('openai');
  return { id: primeiro.id, baseUrl: primeiro.baseUrl, model: primeiro.model };
}

/** Auto-conexão só uma vez por carregamento, inclusive com o duplo mount do StrictMode em DEV. */
let autoConexaoTentada = false;

export function ChatPanel(): ReactElement {
  const thread = useChat((s) => s.thread);
  const streaming = useChat((s) => s.streaming);
  const ferramentas = useChat((s) => s.tools);
  const erro = useChat((s) => s.error);
  const info = useChat((s) => s.info);
  const infoError = useChat((s) => s.infoError);
  const infoLoading = useChat((s) => s.infoLoading);
  const configOpen = useChat((s) => s.configOpen);
  const saving = useChat((s) => s.saving);
  const configError = useChat((s) => s.configError);
  const client = useAgentUi((s) => s.client);
  const [aberto, setAberto] = useState(false);
  const [porta, setPorta] = useState(String(AGENT_DEFAULT_PORT));
  const [token, setToken] = useState('');
  const [erroConexao, setErroConexao] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const [provedor, setProvedor] = useState<ProvedorId>(() => provedorInicial().id);
  const [baseUrl, setBaseUrl] = useState(() => provedorInicial().baseUrl);
  const [modelo, setModelo] = useState(() => provedorInicial().model);
  const [chave, setChave] = useState('');
  const listaRef = useRef<HTMLDivElement | null>(null);
  const entradaRef = useRef<HTMLTextAreaElement | null>(null);
  const portaRef = useRef<HTMLInputElement | null>(null);
  const autoConexao = useRef<ReturnType<typeof criarAutoConexao> | null>(null);
  const projectId = idDoProjeto();

  const conectado = client.status === 'ready';
  const ocupado = client.status === 'connecting' || client.status === 'pairing';
  const erroDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  if (!autoConexao.current) {
    autoConexao.current = criarAutoConexao({
      conectar: (port, tok) => connectAgent(port, tok),
      preencher: (alvo) => {
        setPorta(String(alvo.port));
        setToken(alvo.token);
      },
      jaConectado: () => agentClient()?.state.status === 'ready',
    });
  }

  // Auto-conexão do launcher (`?token=…&port=…`), uma vez por carregamento e só em loopback. O token não é logado
  // nem persistido: só vai ao cliente WS que o mantém em memória. Em desenvolvimento, sem token na URL, tenta o
  // token padrão do launcher para o chat abrir conectado (o formulário continua disponível se falhar).
  useEffect(() => {
    if (typeof window === 'undefined' || autoConexaoTentada) return;
    autoConexaoTentada = true;
    const params = new URLSearchParams(window.location.search);
    const search = params.get('token')
      ? window.location.search
      : import.meta.env.DEV
        ? `?token=dev-local-hestia-token&port=${AGENT_DEFAULT_PORT}`
        : window.location.search;
    void autoConexao.current?.(search, window.location.hostname)
      .catch((e: unknown) => setErroConexao(erroDe(e)));
  }, []);

  // A thread acompanha o projeto aberto (uma por projeto).
  useEffect(() => {
    void useChat.getState().load(projectId);
  }, [projectId]);

  // O chat usa o cliente WS ativo; sem pareamento não há transporte e os botões de envio ficam desligados.
  useEffect(() => {
    bindChatAgent(client.status === 'ready' ? agentClient() : null);
    return () => bindChatAgent(null);
  }, [client.status]);

  useEffect(() => {
    if (!aberto) return;
    if (conectado) entradaRef.current?.focus();
    else portaRef.current?.focus();
  }, [aberto, conectado]);

  // Acompanha o fim da lista enquanto chegam deltas.
  useEffect(() => {
    const lista = listaRef.current;
    if (lista) lista.scrollTop = lista.scrollHeight;
  }, [thread, streaming]);

  const conectar = (): void => {
    setErroConexao(null);
    const numero = Number(porta);
    if (!Number.isInteger(numero) || numero < 1024 || numero > 65535) {
      setErroConexao('Porta inválida (1024..65535).');
      return;
    }
    if (token.trim().length < AGENT_MIN_TOKEN) {
      setErroConexao(`Token 1.1 curto: mínimo ${AGENT_MIN_TOKEN} caracteres.`);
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

  const escolherProvedor = (id: string): void => {
    const preset = presetDe(id);
    setProvedor(preset.id);
    useChat.getState().limparModelos();
    if (!preset.baseUrl) return; // Custom: mantém o que já foi digitado.
    setBaseUrl(preset.baseUrl);
    setModelo(preset.model);
  };

  const salvarProvedor = (): void => {
    const req = { baseUrl, model: modelo, ...(chave.trim() ? { apiKey: chave.trim() } : {}) };
    void useChat.getState().configurar(req).then((ok) => {
      if (ok) setChave(''); // Salvou: a chave sai da tela e não fica em lugar nenhum do app.
    });
  };

  const enviar = (): void => {
    if (!thread || streaming || !conectado || !texto.trim()) return;
    const mensagem = texto;
    setTexto('');
    void useChat.getState().send(mensagem);
  };

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={abrirPainel}
        aria-expanded={false}
        aria-label="Abrir o assistente"
        style={{ ...botao, position: 'fixed', right: 16, bottom: 16, zIndex: 70, boxShadow: '0 3px 10px rgba(0,0,0,.2)' }}
      >
        Assistente{streaming ? ' •' : ''}
      </button>
    );
  }

  return (
    <aside
      role="complementary"
      aria-label="Assistente"
      data-testid="chat-panel"
      style={{
        position: 'fixed',
        top: 52,
        right: 0,
        bottom: 0,
        width: 'min(360px, 100vw)',
        zIndex: 70,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--sheet, #fff)',
        borderLeft: '1px solid var(--line, #c9c9c9)',
        boxShadow: '-6px 0 20px rgba(0,0,0,.12)',
        fontSize: 12,
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        if (configOpen) useChat.getState().closeConfig();
        else if (confirmando) setConfirmando(false);
        else setAberto(false);
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderBottom: '1px solid var(--line, #e4e4e4)' }}>
        <strong style={{ flex: 1 }}>Assistente</strong>
        <span style={legenda} title={client.message}>
          {conectado ? (info?.configured ? `Configurado: ${info.model || 'modelo'}` : 'modelo não configurado') : 'bridge desconectado'}
        </span>
        <button
          type="button"
          aria-label="Configurar o provedor"
          aria-pressed={configOpen}
          title="Configurar o provedor de IA (chave da IA)"
          onClick={() => {
            if (!conectado) {
              setErroConexao('Conecte o bridge primeiro. O token do bridge é a senha local; a chave da IA vai aqui no ⚙.');
              return;
            }
            if (configOpen) useChat.getState().closeConfig();
            else useChat.getState().openConfig();
          }}
          style={botao}
        >
          ⚙
        </button>
        <button type="button" onClick={() => setAberto(false)} aria-label="Fechar o assistente" style={botao}>
          ×
        </button>
      </header>

      {!conectado && (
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px' }}>
          <span style={{ ...legenda, flex: 1 }}>{infoLoading ? 'Consultando o bridge…' : info?.host ? `provedor: ${info.host}` : ''}</span>
          <button type="button" onClick={() => { disconnectAgent(); bindChatAgent(null); }} style={botao}>
            Desconectar
          </button>
        </div>
      )}

      {conectado && configOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            salvarProvedor();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderBottom: '1px solid var(--line, #e4e4e4)' }}
        >
          <div style={legenda}>Provedor OpenAI-compatible do bridge. A chave vai uma vez ao processo local, nunca ao app.</div>
          <select aria-label="Provedor do modelo" value={provedor} onChange={(e) => escolherProvedor(e.target.value)} style={campo}>
            {PROVEDORES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <input
            aria-label="URL base do provedor"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              useChat.getState().limparModelos();
            }}
            placeholder="https://api.openai.com/v1"
            style={campo}
          />
          <CampoModelo provedor={provedor} baseUrl={baseUrl} chave={chave} modelo={modelo} onModelo={setModelo} />
          <div style={legenda}>
            <strong>2) Chave da IA:</strong> é a chave do provedor (OpenAI/OpenRouter/etc.). Fica só no bridge — não é o
            token de conexão local.
          </div>
          <input
            aria-label="Chave da IA (provedor)"
            type="password"
            autoComplete="off"
            value={chave}
            onChange={(e) => setChave(e.target.value)}
            placeholder={presetDe(provedor).local ? 'vazio neste provedor local' : 'cole a chave aqui'}
            style={campo}
          />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="submit" style={botao} disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar'}
            </button>
            <button
              type="button"
              style={{ ...botao, border: 'none', background: 'transparent', textDecoration: 'underline', padding: '4px 2px' }}
              onClick={() => {
                setChave('');
                useChat.getState().closeConfig();
              }}
            >
              configurar depois
            </button>
          </div>
          {configError ? <div role="alert" style={falha}>{configError}</div> : null}
          <div style={legenda}>Só a URL base e o modelo ficam lembrados; a chave não é guardada no app.</div>
        </form>
      )}

      {conectado && !configOpen && info && !info.configured && (
        <div role="status" style={{ ...aviso, margin: '0 10px 6px' }}>
          Modelo não configurado. Use <strong>⚙</strong> para escolher o provedor e informar a chave (ela fica só no bridge).
        </div>
      )}

      {infoError ? <div role="alert" style={{ ...falha, padding: '0 10px 6px' }}>{infoError}</div> : null}
      {erro ? <div role="alert" style={{ ...falha, padding: '0 10px 6px' }}>{erro}</div> : null}

      <div
        ref={listaRef}
        role="log"
        aria-live="polite"
        aria-label="Mensagens do assistente"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px' }}
      >
        {thread && thread.messages.length > 0 ? (
          thread.messages.map((m) => <Mensagem key={m.id} mensagem={m} />)
        ) : (
          <div style={legenda}>Nenhuma mensagem neste projeto. Pergunte algo sobre o modelo em edição.</div>
        )}
        <FerramentasStatus ferramentas={ferramentas} />
        {streaming && ferramentas.length === 0 ? (
          <div style={{ ...legenda, fontStyle: 'italic' }}>Assistente respondendo…</div>
        ) : null}
      </div>

      <footer style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderTop: '1px solid var(--line, #e4e4e4)' }}>
        <div style={legenda}>O assistente pode alterar o projeto; cada lote é um passo de Desfazer.</div>
        <textarea
          ref={entradaRef}
          aria-label="Mensagem para o assistente"
          rows={3}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            enviar();
          }}
          placeholder="Escreva para o assistente… (Enter envia, Shift+Enter quebra)"
          style={{ ...campo, resize: 'vertical', minHeight: 52, maxHeight: 160 }}
          disabled={!conectado}
        />
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {streaming ? (
            <button type="button" onClick={() => void useChat.getState().stop()} style={botao}>
              Parar
            </button>
          ) : (
            <button type="button" onClick={enviar} disabled={!conectado || !thread || !texto.trim()} style={botao}>
              Enviar
            </button>
          )}
          {confirmando ? (
            <>
              <span style={legenda}>Limpar a conversa deste projeto?</span>
              <button
                type="button"
                style={{ ...botao, color: '#b53a2a' }}
                onClick={() => {
                  setConfirmando(false);
                  setTexto('');
                  void useChat.getState().clear();
                }}
              >
                Sim, limpar
              </button>
              <button type="button" style={botao} onClick={() => setConfirmando(false)}>
                Não
              </button>
            </>
          ) : (
            <button
              type="button"
              style={botao}
              disabled={!thread || (thread.messages.length === 0 && !streaming)}
              onClick={() => setConfirmando(true)}
            >
              Limpar
            </button>
          )}
          <button
            type="button"
            style={{ ...botao, marginLeft: 'auto' }}
            disabled={!thread || thread.messages.length === 0}
            onClick={() => useChat.getState().exportar()}
          >
            Exportar .md
          </button>
        </div>
      </footer>
    </aside>
  );
}
