/**
 * Estado do painel de chat (Zustand).
 *
 * Um projeto tem VÁRIAS sessões (threads); a aberta vive na memória + persistência e a lista é só leitura do que está
 * guardado para ESTE projeto (nunca de outro). O transporte é o WS do bridge. Eventos de outra thread são ignorados. O histórico enviado já sai truncado por `fitChatHistory` (contrato congelado).
 */

import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { newId } from '@hestia/model';
import { createChatTransport, type ChatTransport } from './client.ts';
import { createChatPersistence, type ChatPersistence } from './persistence.ts';
import { baixarMarkdown, threadToMarkdown } from './exportar.ts';
import { aplicarFerramenta, type FerramentaChat } from './ferramentas.ts';
import { CONVERSA_ZERADA, juntarSessoes, resumoDe, tituloDe, type ChatSessaoResumo } from './sessoes.ts';
import { criarAcoesDeSessao } from './sessoesStore.ts';
import { criarAcoesDeModelos } from './modelosStore.ts';

export type { ChatSessaoResumo } from './sessoes.ts';
import {
  CHAT_LIMITS,
  fitChatHistory,
  type ChatConfigureRequest,
  type ChatEvent,
  type ChatInfo,
  type ChatMessage,
  type ChatModel,
  type ChatModelsRequest,
  type ChatThread,
} from './types.ts';
import {
  armazenamentoDePrefs,
  lerConfirmarAntes,
  lerProvedor,
  salvarConfirmarAntes,
  salvarProvedor,
  type ChatPrefsStorage,
} from './prefs.ts';
import type { AgentClient } from '../session/wsClient.ts';

export interface ChatState {
  readonly projectId: string | null;
  readonly thread: ChatThread | null;
  /** Sessões guardadas do projeto atual (a aberta entra assim que tem mensagem), da mais recente para a mais antiga. */
  readonly sessoes: readonly ChatSessaoResumo[];
  readonly streaming: boolean;
  readonly error: string | null;
  readonly info: ChatInfo | null;
  readonly infoError: string | null;
  readonly infoLoading: boolean;
  /** Wizard do provedor visível (abre sozinho quando `chat.info` diz que falta configurar). */
  readonly configOpen: boolean;
  readonly saving: boolean;
  readonly configError: string | null;
  /** Último provedor salvo (ou lembrado do `localStorage`); só URL base e modelo, nunca a chave. */
  readonly configBaseUrl: string;
  readonly configModel: string;
  /** Ferramentas da resposta atual (`chat.event` tipo `tool`); transiente, nunca persistido. */
  readonly tools: readonly FerramentaChat[];
  /** Catálogo da última busca (nunca persistido); o painel monta o `<datalist>` com ele. */
  readonly modelos: readonly ChatModel[];
  readonly buscandoModelos: boolean;
  readonly erroModelos: string | null;
  /** Base da última busca: trocar de provedor/URL invalida a lista. */
  readonly modelosBaseUrl: string | null;
  /** Provedor detectado/conhecido da última busca (só o nome; vem do bridge). */
  readonly modelosProvedor: string | null;
  /** "Confirmar antes de aplicar" (ligado por padrão); o bridge pede o cartão na primeira gravação do pedido. */
  readonly confirmarAntes: boolean;
  /** Cartão pendente (Aplicar/Descartar); o bridge espera a decisão. */
  readonly proposta: { readonly proposalId: string; readonly title: string; readonly summary: string } | null;
  /** Lotes gravados pelo pedido atual/último (>0 habilita "Desfazer este pedido"). */
  readonly pedidoAplicado: number;
  readonly desfazendo: boolean;
  readonly avisoDesfazer: string | null;
  definirConfirmar(valor: boolean): void;
  /** Responde ao cartão do pedido. */
  decidir(aplicar: boolean): Promise<void>;
  /** Desfaz o pedido inteiro (um único passo de Desfazer no projeto). */
  desfazerPedido(): Promise<void>;
  /** Anexa (ou remove) o transporte do bridge; assina o `chat.event` enquanto durar. */
  setTransport(transport: ChatTransport | null): void;
  openConfig(): void;
  closeConfig(): void;
  /** Envia o provedor ao bridge (`chat.configure`) e atualiza o `info` com a resposta. */
  configurar(request: ChatConfigureRequest): Promise<boolean>;
  /** Pede a lista ao bridge (`chat.models`); falha vira `erroModelos` e o campo manual continua valendo. */
  buscarModelos(request: ChatModelsRequest): Promise<void>;
  /** Esquece o catálogo (troca de provedor/base) e descarta respostas de buscas em voo. */
  limparModelos(): void;
  /** Troca de projeto: carrega a sessão mais recente guardada ou abre uma vazia. */
  load(projectId: string): Promise<void>;
  /** Abre uma sessão nova e vazia no projeto (a atual fica guardada; parar o que estiver respondendo). */
  novaSessao(): Promise<void>;
  /** Abre outra sessão guardada do projeto atual. */
  abrirSessao(threadId: string): Promise<void>;
  /** Apaga uma sessão do projeto; se era a aberta, abre a mais recente restante ou uma vazia. */
  apagarSessao(threadId: string): Promise<void>;
  /** O projeto ganhou uma identidade estável (uid): a sessão aberta e a lista passam a pertencer a ela. */
  renomearProjeto(novoId: string): void;
  refreshInfo(): Promise<void>;
  /** Envia o texto como mensagem do humano e deixa o assistente em streaming. */
  send(text: string): Promise<void>;
  /** Pede ao bridge para parar; o texto já recebido fica. */
  stop(): Promise<void>;
  /** Apaga a sessão aberta (o painel abre uma vazia). As outras sessões do projeto ficam. */
  clear(): Promise<void>;
  /** Baixa a conversa como `.md`. */
  exportar(): void;
  /** Markdown da thread atual (vazio sem thread). */
  markdown(): string;
}

export interface ChatStoreOptions {
  readonly persistence?: ChatPersistence;
  readonly transport?: ChatTransport | null;
  /** Onde lembrar URL base/modelo; `null` desliga. A chave nunca é gravada. */
  readonly prefs?: ChatPrefsStorage | null;
  readonly now?: () => number;
  readonly createId?: (prefix: string) => string;
}

const mensagemDe = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro)).slice(0, 300);

export function createChatStore(options: ChatStoreOptions = {}): UseBoundStore<StoreApi<ChatState>> {
  const persistencia = options.persistence ?? createChatPersistence();
  const prefs = options.prefs !== undefined ? options.prefs : armazenamentoDePrefs();
  const lembrado = lerProvedor(prefs);
  const agora = options.now ?? (() => Date.now());
  const criarId = options.createId ?? newId;
  let transporte: ChatTransport | null = null;
  let cancelarEventos: (() => void) | null = null;
  let geracao = 0;
  /** Id devolvido pelo bridge no `chat.send`; os eventos dele podem chegar antes da resposta. */
  let remoto: string | null = null;

  const novaThread = (projectId: string): ChatThread => ({
    id: criarId('chat'),
    projectId,
    title: 'Conversa',
    messages: [],
    updatedAt: agora(),
  });

  const loja = create<ChatState>((set, get) => {
    const gravar = (thread: ChatThread): void => {
      set({ thread, sessoes: juntarSessoes(get().sessoes, thread) });
      if (thread.messages.length > 0) void persistencia.save(thread).catch(() => undefined);
    };

    const trocarMensagens = (thread: ChatThread, messages: readonly ChatMessage[], salvar: boolean): void => {
      const atualizada: ChatThread = { ...thread, messages, updatedAt: agora() };
      if (salvar) gravar(atualizada);
      else set({ thread: atualizada });
    };

    const cancelarEmCurso = (): void => {
      const atual = get();
      if (!atual.streaming) return;
      const id = remoto ?? atual.thread?.id;
      if (transporte && id) void transporte.cancel(id).catch(() => undefined);
    };

    const aplicarEvento = (evento: ChatEvent): void => {
      const { thread, streaming } = get();
      if (!thread) return;
      if (evento.threadId !== (remoto ?? thread.id)) return;
      if (evento.type === 'delta') {
        if (!streaming) return;
        let indice = -1;
        for (let i = thread.messages.length - 1; i >= 0; i--) {
          if (thread.messages[i]?.role === 'assistant') {
            indice = i;
            break;
          }
        }
        const alvo = indice >= 0 ? thread.messages[indice] : undefined;
        if (!alvo) return;
        const texto = (alvo.text + evento.text).slice(0, CHAT_LIMITS.maxReplyChars);
        const messages = thread.messages.map((m, i) => (i === indice ? { ...m, text: texto } : m));
        trocarMensagens(thread, messages, false);
        return;
      }
      // Fora da resposta atual (depois de parar/concluir) o status de ferramenta não interessa mais.
      if (evento.type === 'tool') {
        if (!streaming) return;
        set({ tools: aplicarFerramenta(get().tools, evento, agora()) });
        return;
      }
      if (evento.type === 'proposal') {
        if (!streaming) return;
        set({ proposta: { proposalId: evento.proposalId, title: evento.title, summary: evento.summary } });
        return;
      }
      if (evento.type === 'applied') {
        set({ pedidoAplicado: evento.count, avisoDesfazer: null });
        return;
      }
      if (evento.type === 'done') {
        remoto = null;
        set({ streaming: false, tools: [], proposta: null });
        gravar({ ...(get().thread ?? thread), updatedAt: agora() });
        return;
      }
      remoto = null;
      const messages = thread.messages.filter((m) => !(m.role === 'assistant' && m.text === ''));
      set({ streaming: false, tools: [], proposta: null, error: evento.message.slice(0, 300) || 'O bridge devolveu um erro.' });
      gravar({ ...thread, messages, updatedAt: agora() });
    };

    const anexar = (novo: ChatTransport | null): void => {
      cancelarEventos?.();
      cancelarEventos = null;
      transporte = novo;
      // Outro bridge (ou nenhum) é outro provedor: o catálogo antigo não vale mais.
      get().limparModelos();
      if (!novo) {
        remoto = null;
        set({ info: null, infoError: null, infoLoading: false, tools: [], proposta: null });
        if (get().streaming) set({ streaming: false, error: 'Conexão com o bridge encerrada; a resposta parou.' });
        return;
      }
      cancelarEventos = novo.onEvent(aplicarEvento);
      // O bridge guarda a política só em memória: reenvia a escolha do painel a cada conexão.
      void novo.policy(get().confirmarAntes).catch(() => undefined);
      void get().refreshInfo();
    };

    const acoesDeSessao = criarAcoesDeSessao<ChatState>({
      get,
      set,
      persistencia,
      novaThread,
      zerarConversa: () => CONVERSA_ZERADA,
      // Troca a conversa aberta: para a resposta em curso e invalida carregamentos antigos; devolve a geração nova.
      interromper: () => {
        cancelarEmCurso();
        remoto = null;
        return ++geracao;
      },
      geracaoAtual: () => geracao,
    });

    const acoesDeModelos = criarAcoesDeModelos({ get, set, transporte: () => transporte });

    return {
      projectId: null,
      thread: null,
      sessoes: [],
      streaming: false,
      error: null,
      info: null,
      infoError: null,
      infoLoading: false,
      configOpen: false,
      saving: false,
      configError: null,
      configBaseUrl: lembrado?.baseUrl ?? '',
      configModel: lembrado?.model ?? '',
      tools: [],
      confirmarAntes: lerConfirmarAntes(prefs),
      proposta: null,
      pedidoAplicado: 0,
      desfazendo: false,
      avisoDesfazer: null,
      definirConfirmar(valor) {
        set({ confirmarAntes: valor });
        salvarConfirmarAntes(prefs, valor);
        void transporte?.policy(valor).catch((erro: unknown) => set({ error: mensagemDe(erro) }));
      },
      async decidir(aplicar) {
        const { proposta } = get();
        if (!proposta || !transporte) return;
        set({ proposta: null });
        try {
          await transporte.decide(proposta.proposalId, aplicar);
        } catch (erro) {
          set({ error: mensagemDe(erro) });
        }
      },
      async desfazerPedido() {
        const atual = transporte;
        if (!atual || get().pedidoAplicado <= 0 || get().desfazendo) return;
        set({ desfazendo: true, avisoDesfazer: null });
        try {
          const r = await atual.undo();
          if (transporte !== atual) return;
          if (r.ok) set({ desfazendo: false, pedidoAplicado: 0, avisoDesfazer: 'Pedido desfeito.' });
          else set({ desfazendo: false, avisoDesfazer: r.message });
        } catch (erro) {
          if (transporte === atual) set({ desfazendo: false, avisoDesfazer: mensagemDe(erro) });
        }
      },
      modelos: [],
      buscandoModelos: false,
      erroModelos: null,
      modelosBaseUrl: null,
      modelosProvedor: null,
      setTransport: anexar,
      openConfig() {
        set({ configOpen: true, configError: null });
      },
      closeConfig() {
        set({ configOpen: false, configError: null });
      },
      async configurar(request) {
        const atual = transporte;
        if (!atual) {
          set({ configOpen: true, saving: false, configError: 'Conecte o bridge em loopback para configurar o provedor.' });
          return false;
        }
        const baseDoCatalogo = get().modelosBaseUrl;
        set({ saving: true, configError: null });
        try {
          const info = await atual.configure(request);
          if (transporte !== atual) return false;
          const baseUrl = request.baseUrl.trim();
          set({
            info,
            saving: false,
            configError: null,
            configOpen: !info.configured,
            configBaseUrl: baseUrl,
            configModel: info.model,
          });
          // Outra base é outro catálogo: some com a lista antiga (a chave fica fora disso).
          if (baseDoCatalogo !== null && baseDoCatalogo !== baseUrl) get().limparModelos();
          if (info.configured) salvarProvedor(prefs, { baseUrl, model: info.model });
          return info.configured;
        } catch (erro) {
          if (transporte === atual) set({ saving: false, configOpen: true, configError: mensagemDe(erro) });
          return false;
        }
      },
      ...acoesDeModelos,
      async load(projectId) {
        cancelarEmCurso();
        const minha = ++geracao;
        remoto = null;
        set({
          projectId,
          thread: null,
          sessoes: [],
          ...CONVERSA_ZERADA,
          info: null,
          infoError: null,
          infoLoading: false,
        });
        let guardadas: ChatThread[] = [];
        try {
          guardadas = await persistencia.list(projectId);
        } catch {
          guardadas = [];
        }
        if (minha !== geracao) return;
        // Só entram sessões deste projeto (a persistência já filtra; a checagem aqui é um cinto a mais).
        guardadas = guardadas.filter((t) => t.projectId === projectId && t.messages.length > 0);
        const aberta = guardadas[0] ?? novaThread(projectId);
        set({ thread: aberta, sessoes: guardadas.map(resumoDe) });
        void get().refreshInfo();
      },
      ...acoesDeSessao,
      async refreshInfo() {
        const atual = transporte;
        if (!atual) {
          set({ info: null, infoLoading: false, infoError: null });
          return;
        }
        set({ infoLoading: true });
        try {
          const info = await atual.info();
          if (transporte !== atual) return;
          set({
            info,
            infoError: null,
            infoLoading: false,
            ...(info.configured ? {} : { configOpen: true }),
            configModel: info.model || get().configModel,
          });
        } catch (erro) {
          if (transporte !== atual) return;
          set({ info: null, infoError: mensagemDe(erro), infoLoading: false });
        }
      },
      async send(texto) {
        const limpo = texto.replace(/\r\n?/g, '\n').slice(0, CHAT_LIMITS.maxMessageChars);
        if (!limpo.trim()) return;
        const { thread, projectId, streaming } = get();
        if (!thread || !projectId) {
          set({ error: 'Abra um projeto para conversar.' });
          return;
        }
        if (streaming) return;
        if (!transporte) {
          set({ error: 'Conecte o bridge em loopback para enviar.' });
          return;
        }
        const agoraMs = agora();
        const usuario: ChatMessage = { id: criarId('msg'), role: 'user', text: limpo, at: agoraMs };
        const assistente: ChatMessage = { id: criarId('msg'), role: 'assistant', text: '', at: agoraMs };
        const historico = fitChatHistory([...thread.messages, usuario]);
        const comMensagens: ChatThread = {
          ...thread,
          title: thread.messages.length === 0 ? tituloDe(limpo) : thread.title,
          messages: [...thread.messages, usuario, assistente],
          updatedAt: agoraMs,
        };
        remoto = null;
        set({ thread: comMensagens, sessoes: juntarSessoes(get().sessoes, comMensagens), streaming: true, error: null, tools: [], proposta: null, pedidoAplicado: 0, avisoDesfazer: null });
        void persistencia.save(comMensagens).catch(() => undefined);
        try {
          const resposta = await transporte.send({ threadId: thread.id, projectId, messages: historico });
          if (get().thread?.id === thread.id) remoto = resposta.threadId;
        } catch (erro) {
          const atual = get().thread;
          if (atual && atual.id === thread.id) {
            const messages = atual.messages.filter((m) => !(m.id === assistente.id && m.text === ''));
            set({ streaming: false, error: mensagemDe(erro), tools: [] });
            gravar({ ...atual, messages, updatedAt: agora() });
          }
          remoto = null;
        }
      },
      async stop() {
        const { thread, streaming } = get();
        if (!thread || !streaming) return;
        const id = remoto ?? thread.id;
        remoto = null;
        // O que já estava em execução não vai terminar: some com o status "running" (o "done" fica como histórico).
        set({ streaming: false, proposta: null, tools: get().tools.filter((f) => f.status !== 'running') });
        if (!transporte) return;
        try {
          await transporte.cancel(id);
        } catch (erro) {
          set({ error: mensagemDe(erro) });
        }
        const atual = get().thread;
        if (atual && atual.id === thread.id) gravar({ ...atual, updatedAt: agora() });
      },
      async clear() {
        const { projectId, thread, streaming } = get();
        if (!projectId) return;
        if (streaming) await get().stop();
        const nova = novaThread(projectId);
        remoto = null;
        ++geracao;
        const resto = get().sessoes.filter((r) => r.id !== thread?.id);
        set({ thread: nova, sessoes: resto, streaming: false, error: null, tools: [], proposta: null, pedidoAplicado: 0, avisoDesfazer: null });
        if (!thread) return;
        try {
          await persistencia.remove(projectId, thread.id);
        } catch {
          // Sem armazenamento, limpar é só trocar a thread em memória.
        }
      },
      exportar() {
        const thread = get().thread;
        if (thread) baixarMarkdown(thread);
      },
      markdown() {
        const thread = get().thread;
        return thread ? threadToMarkdown(thread) : '';
      },
    };
  });

  loja.getState().setTransport(options.transport ?? null);
  return loja;
}

/** Store padrão do app (uma instância; o painel lê daqui). */
export const useChat = createChatStore();

/** Liga/desliga o transporte do chat ao cliente WS ativo (o painel chama ao conectar). */
export function bindChatAgent(agent: AgentClient | null): void {
  useChat.getState().setTransport(agent ? createChatTransport(agent) : null);
}
