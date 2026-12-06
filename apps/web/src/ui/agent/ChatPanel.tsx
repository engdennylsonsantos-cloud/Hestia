import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactElement } from 'react';
import { newId, pluginProjectUid } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { agentClient, connectAgent, disconnectAgent, useAgentUi } from '../../session/store.ts';
import { AGENT_DEFAULT_PORT, AGENT_MIN_TOKEN } from '../../session/wsClient.ts';
import { bindChatAgent, useChat } from '../../chat/store.ts';
import { criarAutoConexao } from '../../chat/autoConnect.ts';
import { FerramentasStatus } from '../../chat/FerramentasStatus.tsx';
import { ChatConfigForm } from './ChatConfigForm.tsx';
import { CartaoProposta, ControlesDeGravacao } from './ChatGravacao.tsx';
import { formatarData } from '../../chat/exportar.ts';
import { ChatConnect } from './ChatConnect.tsx';
import { ChatSessoes } from './ChatSessoes.tsx';
import { identidadeDoProjeto } from '../../chat/identidade.ts';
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

/** Muda a cada carregamento do app: rascunhos (projeto sem pasta nem uid) não herdam conversa de outro carregamento. */
const PAGINA = newId('pg');

/** Identidade do projeto aberto (a chave das sessões). Não grava nada no projeto: só lê. */
function identidadeAtual(): string {
  const projeto = editor.project;
  return identidadeDoProjeto(
    { pasta: editor.pastaNaBiblioteca, uid: projeto ? pluginProjectUid(projeto) : undefined, geracao: editor.geracaoDoProjeto },
    PAGINA,
  ).id;
}

/** Assina a identidade: o painel re-renderiza ao abrir/criar projeto (o `App` não assina o projeto inteiro). */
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

/**
 * Rascunho sem uid: grava um `projectUid` (o mesmo que os suplementos usam) para a conversa sobreviver ao F5 e a
 * "Salvar como". Só no primeiro envio: o assistente vai alterar o projeto de qualquer modo.
 */
function fixarIdentidade(): string {
  const projeto = editor.project;
  if (projeto && !editor.pastaNaBiblioteca && !pluginProjectUid(projeto)) {
    editor.store.exec({ type: 'ensurePluginProjectUid', uid: newId('prj') });
  }
  return identidadeAtual();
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
  const client = useAgentUi((s) => s.client);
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
    const geracao = editor.geracaoDoProjeto;
    const ant = anterior.current;
    anterior.current = { id: projectId, geracao };
    const chat = useChat.getState();
    // Mesmo projeto ganhando identidade estável (uid no primeiro envio, ou "Salvar" numa pasta) com conversa aberta:
    // as sessões vão junto. Projeto diferente (outra geração) ou conversa ainda vazia: carrega o que for dele.
    if (ant && ant.geracao === geracao && chat.projectId === ant.id && chat.thread && chat.thread.messages.length > 0) {
      chat.renomearProjeto(projectId);
      return;
    }
    void chat.load(projectId);
  }, [projectId]);

  // Painel aberto reserva a coluna da direita (não cobre faixa, abas nem os botões dos diálogos).
  useEffect(() => {
    document.body.classList.toggle('chat-aberto', aberto);
    return () => document.body.classList.remove('chat-aberto');
  }, [aberto]);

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
      <button
        type="button"
        onClick={abrirPainel}
        aria-expanded={false}
        aria-label="Abrir o assistente"
        style={{ ...botao, position: 'fixed', right: 16, bottom: 44, zIndex: 45, boxShadow: '0 3px 10px rgba(0,0,0,.2)' }}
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
        top: 0,
        right: 0,
        bottom: 0,
        width: 'min(360px, 100vw)',
        // Abaixo dos diálogos (.overlay z 50) e do menu Arquivo: nada do app fica coberto pelo painel.
        zIndex: 45,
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

      {conectado && configOpen && <ChatConfigForm />}

      {conectado && !configOpen && info && !info.configured && (
        <div role="status" style={{ ...aviso, margin: '0 10px 6px' }}>
          Modelo não configurado. Use <strong>⚙</strong> para escolher o provedor e informar a chave (ela fica só no bridge).
        </div>
      )}

      {conectado && <ChatSessoes conectado={conectado} />}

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
          <div style={legenda}>Sessão vazia. Pergunte algo ou peça uma alteração no modelo em edição (ex.: “crie uma sala 4×5 com porta e janela”).</div>
        )}
        <FerramentasStatus ferramentas={ferramentas} />
        {streaming && ferramentas.length === 0 ? (
          <div style={{ ...legenda, fontStyle: 'italic' }}>Assistente respondendo…</div>
        ) : null}
      </div>

      <CartaoProposta />

      <footer style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderTop: '1px solid var(--line, #e4e4e4)' }}>
        <div style={legenda}>O assistente pode alterar o projeto; cada pedido aplicado é um único passo de Desfazer.</div>
        <ControlesDeGravacao conectado={conectado} />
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
              <span style={legenda}>Apagar esta sessão?</span>
              <button
                type="button"
                style={{ ...botao, color: '#b53a2a' }}
                onClick={() => {
                  setConfirmando(false);
                  setTexto('');
                  void useChat.getState().clear();
                }}
              >
                Sim, apagar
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
              Apagar sessão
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
