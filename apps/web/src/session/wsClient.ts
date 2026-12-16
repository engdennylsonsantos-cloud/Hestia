/**
 * Cliente WS do agent host: pareamento 1.1 e RPC 1.2 (pedido/resposta por `id`).
 *
 * Direção (D8): o Hestia roda no navegador e NÃO abre porta. O bridge (`tools/hestia-mcp`) escuta em loopback e o app
 * conecta como CLIENTE, como já faz com o renderizador. O token fica só na memória da UI — nada de `localStorage`.
 *
 * Formatos congelados aqui (o lado servidor do bridge ainda é stub — PEDIDO ao t1):
 *
 * 1. Desafio (bridge → app):  {"protocol":"hestia-agent/1.1","rpc":"1.2","serverNonce":"<32 hex>"}
 * 2. Prova   (app → bridge):  {"rpc":"1.2","clientNonce":"<32 hex>","proof":"<hex>"}
 *    proof = HMAC-SHA256(token, "hestia-agent/1.1\n<serverNonce>\n<clientNonce>") em hex minúsculo — a MESMA conta de
 *    `pairingProof` em `tools/hestia-mcp/src/host.ts`. (PEDIDO: convergir com `authProof` de `@hestia/plugin-api`.)
 * 3. Concessão (bridge → app):{"rpc":"1.2","connected":true}  (aceita também "paired":true)
 * 4. Pedido  (bridge → app):  {"rpc":"1.2","id":"<1..64>","method":"<1..64>","params":{...}}
 * 5. Resposta (app → bridge): {"rpc":"1.2","id":"...","result":...}
 *                            {"rpc":"1.2","id":"...","error":{"code":"...","message":"...","details"?:...}}
 * 6. Evento  (app → bridge):  {"rpc":"1.2","event":"<nome>","data":{...}}  (sem id, sem resposta)
 *
 * Falha fechada: antes do pareamento nenhum pedido é atendido; quadro inválido, pareamento repetido ou queda fecham a
 * conexão. Sem reconexão automática: quem quiser tentar de novo chama `connect()` outra vez.
 *
 * O parser, o endereço/token e a prova moram em `wsProtocol.ts` e são reexportados aqui.
 */

import { ActionError } from '@hestia/action-api';
import {
  AGENT_RPC,
  AGENT_TIMEOUT_MS,
  agentUrl,
  normalizeAgentToken,
  normalizeAgentUrl,
  nonceHex,
  pairingProofHex,
  parseAgentFrame,
  type AgentClientState,
  type AgentFrame,
} from './wsProtocol.ts';

export * from './wsProtocol.ts';

/** O mínimo de WebSocket que o cliente usa (permite um dublê nos testes). */
export interface AgentSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { readonly code?: number; readonly reason?: string }) => void) | null;
}

export type AgentMethodHandler = (
  method: string,
  params: Readonly<Record<string, unknown>>,
) => Promise<unknown>;

export interface AgentClientOptions {
  readonly token: string;
  readonly port?: number;
  /** Endereço completo; tem precedência sobre `port`. Só `ws://` em loopback. */
  readonly url?: string;
  /** Atende um pedido do bridge. O erro vira `{ code, message }` na resposta (nunca derruba a conexão sozinho). */
  readonly serve: AgentMethodHandler;
  readonly timeoutMs?: number;
  readonly criarSocket?: (url: string) => AgentSocket;
  readonly onState?: (state: AgentClientState) => void;
  /** Atalho para eventos de servidor→app (o `subscribe` é a forma com cancelamento). */
  readonly onEvent?: (event: string, data: unknown) => void;
}

export interface AgentClient {
  readonly state: AgentClientState;
  /** Resolve quando o pareamento termina; rejeita com mensagem clara em qualquer falha. */
  connect(): Promise<void>;
  disconnect(reason?: string): void;
  /** Evento para o bridge (ex.: `session.changed`). Sem pareamento, não sai nada. */
  notify(event: string, data?: unknown): void;
  /** Pedido app → bridge (reservado; a UI hoje só atende). Rejeita sem pareamento ou no timeout. */
  request(method: string, params?: Readonly<Record<string, unknown>>, timeoutMs?: number): Promise<unknown>;
  /** Assina eventos de servidor→app (ex.: `chat.event`). O retorno cancela a assinatura. */
  subscribe(listener: (event: string, data: unknown) => void): () => void;
}

const mensagemDe = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro)).slice(0, 200);

function erroDe(erro: unknown): { code: string; message: string; details?: unknown } {
  if (erro instanceof ActionError) {
    return { code: erro.code, message: erro.message, ...(erro.details === undefined ? {} : { details: erro.details }) };
  }
  return { code: 'internal', message: mensagemDe(erro) };
}

export function createAgentClient(options: AgentClientOptions): AgentClient {
  const timeoutMs = options.timeoutMs ?? AGENT_TIMEOUT_MS;
  let estado: AgentClientState = { status: 'idle', message: 'Desconectado.', url: null };
  let socket: AgentSocket | null = null;
  let urlAtual: string | null = null;
  let tokenAtual: string | null = null;
  let pareado = false;
  let aguardandoConcessao = false;
  let encerrando = false;
  let fila: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let espera: { resolve: () => void; reject: (erro: Error) => void } | null = null;
  const pendentes = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const ouvintes = new Set<(event: string, data: unknown) => void>();
  let seq = 0;

  const definir = (status: AgentClientState['status'], message: string, url = urlAtual): void => {
    estado = { status, message, url };
    options.onState?.(estado);
  };
  const limparTimer = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const armarTimer = (mensagem: string): void => {
    limparTimer();
    timer = setTimeout(() => falhar(mensagem), timeoutMs);
  };
  const enviar = (quadro: Readonly<Record<string, unknown>>): void => {
    if (!socket) return;
    try {
      socket.send(JSON.stringify(quadro));
    } catch (erro) {
      falhar(`Não foi possível enviar ao bridge: ${mensagemDe(erro)}`);
    }
  };
  const emitirEvento = (event: string, data: unknown): void => {
    if (options.onEvent) {
      try {
        options.onEvent(event, data);
      } catch {
        // Um ouvinte com defeito não pode derrubar a conexão nem os outros ouvintes.
      }
    }
    for (const ouvinte of [...ouvintes]) {
      try {
        ouvinte(event, data);
      } catch {
        // Idem: o contrato do evento é "melhor esforço", sem resposta.
      }
    }
  };
  const rejeitarPendentes = (motivo: string): void => {    for (const p of pendentes.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(motivo));
    }
    pendentes.clear();
  };
  const fecharSocket = (codigo: number, motivo: string): void => {
    const s = socket;
    socket = null;
    if (!s) return;
    try {
      s.close(codigo, motivo.slice(0, 100));
    } catch {
      // O socket já pode estar fechado; nada a fazer.
    }
  };
  const falhar = (motivo: string): void => {
    if (estado.status === 'error' || estado.status === 'closed') return;
    encerrando = true;
    limparTimer();
    fecharSocket(1002, motivo);
    pareado = false;
    aguardandoConcessao = false;
    tokenAtual = null;
    rejeitarPendentes(motivo);
    definir('error', motivo);
    const e = espera;
    espera = null;
    e?.reject(new Error(motivo));
  };

  const ficarPronto = (): void => {
    limparTimer();
    pareado = true;
    aguardandoConcessao = false;
    definir('ready', `Pareado com ${urlAtual ?? 'o bridge'}.`);
    const e = espera;
    espera = null;
    e?.resolve();
  };

  const atender = async (pedido: Extract<AgentFrame, { kind: 'request' }>): Promise<void> => {
    try {
      const resultado = await options.serve(pedido.method, pedido.params);
      enviar({ rpc: AGENT_RPC, id: pedido.id, result: resultado === undefined ? null : resultado });
    } catch (erro) {
      enviar({ rpc: AGENT_RPC, id: pedido.id, error: erroDe(erro) });
    }
  };

  const responderDesafio = async (serverNonce: string): Promise<void> => {
    if (!tokenAtual) return falhar('O token saiu da memória antes do pareamento.');
    let clientNonce: string;
    let proof: string;
    try {
      clientNonce = nonceHex();
      proof = await pairingProofHex(tokenAtual, serverNonce, clientNonce);
    } catch (erro) {
      falhar(mensagemDe(erro));
      return;
    }
    if (estado.status !== 'pairing') return;
    enviar({ rpc: AGENT_RPC, clientNonce, proof });
    aguardandoConcessao = true;
    armarTimer('O bridge não concedeu o pareamento a tempo (token 1.1 não confere?).');
  };

  const receber = (raw: unknown): void => {
    if (estado.status === 'error' || estado.status === 'closed' || estado.status === 'idle') return;
    const quadro = parseAgentFrame(raw);
    if (estado.status !== 'ready') {
      if (quadro.kind === 'challenge') {
        void responderDesafio(quadro.serverNonce);
        return;
      }
      if (quadro.kind === 'grant' && aguardandoConcessao) {
        ficarPronto();
        return;
      }
      if (quadro.kind === 'invalid') return falhar(`Quadro inválido do bridge: ${quadro.reason}.`);
      return falhar('O bridge falou fora de ordem no pareamento; a conexão foi encerrada.');
    }
    switch (quadro.kind) {
      case 'request':
        fila = fila.then(() => atender(quadro));
        return;
      case 'response': {
        const p = pendentes.get(quadro.id);
        if (!p) return;
        pendentes.delete(quadro.id);
        clearTimeout(p.timer);
        if (quadro.error) p.reject(new ActionError('internal', `${quadro.error.code}: ${quadro.error.message}`));
        else p.resolve(quadro.result);
        return;
      }
      case 'event':
        emitirEvento(quadro.event, quadro.data);
        return;
      case 'invalid':
        return falhar(`Quadro inválido do bridge: ${quadro.reason}.`);
      default:
        return falhar('Pareamento repetido pelo bridge; a conexão foi encerrada.');
    }
  };

  const criar = options.criarSocket ?? ((url: string): AgentSocket => {
    if (typeof WebSocket === 'undefined') throw new Error('Este ambiente não tem WebSocket.');
    return new WebSocket(url) as unknown as AgentSocket;
  });

  return {
    get state() {
      return estado;
    },
    connect() {
      if (estado.status === 'connecting' || estado.status === 'pairing' || estado.status === 'ready') {
        return Promise.reject(new Error('Já existe uma conexão com o bridge em andamento ou aberta.'));
      }
      const token = normalizeAgentToken(options.token);
      if (!token) {
        const motivo = 'Token 1.1 inválido: 16 a 256 caracteres, sem espaços.';
        definir('error', motivo);
        return Promise.reject(new Error(motivo));
      }
      let url: string;
      try {
        url = options.url !== undefined ? normalizeAgentUrl(options.url) : agentUrl(options.port);
      } catch (erro) {
        const motivo = mensagemDe(erro);
        definir('error', motivo);
        return Promise.reject(new Error(motivo));
      }
      tokenAtual = token;
      urlAtual = url;
      encerrando = false;
      pareado = false;
      aguardandoConcessao = false;
      definir('connecting', 'Conectando ao bridge em loopback...', url);
      return new Promise<void>((resolve, reject) => {
        espera = { resolve, reject };
        let s: AgentSocket;
        try {
          s = criar(url);
        } catch (erro) {
          espera = null;
          tokenAtual = null;
          definir('error', mensagemDe(erro), url);
          reject(new Error(mensagemDe(erro)));
          return;
        }
        socket = s;
        s.onopen = () => {
          if (estado.status !== 'connecting') return;
          definir('pairing', 'Aguardando o desafio de pareamento (1.1)...', url);
          armarTimer('O bridge abriu a conexão mas não desafiou o pareamento a tempo.');
        };
        s.onmessage = (evento) => receber(evento.data);
        s.onerror = () => {
          if (!pareado) falhar('Nenhum bridge atende neste endereço local (ele está em execução?).');
        };
        s.onclose = (evento) => {
          limparTimer();
          socket = null;
          pareado = false;
          aguardandoConcessao = false;
          if (estado.status === 'error' || encerrando) return;
          const motivo = `Conexão com o bridge encerrada${evento.reason ? `: ${evento.reason}` : ''}.`;
          rejeitarPendentes(motivo);
          definir('closed', motivo, url);
          const e = espera;
          espera = null;
          e?.reject(new Error(motivo));
        };
      });
    },
    disconnect(reason = 'Desconectado do bridge.') {
      if (estado.status === 'idle' && !socket) {
        definir('closed', reason);
        return;
      }
      encerrando = true;
      limparTimer();
      fecharSocket(1000, reason);
      pareado = false;
      aguardandoConcessao = false;
      tokenAtual = null;
      rejeitarPendentes(reason);
      definir('closed', reason);
      const e = espera;
      espera = null;
      e?.reject(new Error(reason));
    },
    notify(event, data) {
      if (!pareado) return;
      enviar({ rpc: AGENT_RPC, event, ...(data === undefined ? {} : { data }) });
    },
    request(method, params = {}, tempo = timeoutMs) {
      if (!pareado || !socket) return Promise.reject(new Error('Sem pareamento com o bridge.'));
      const id = `c${++seq}`;
      return new Promise<unknown>((resolve, reject) => {
        const t = setTimeout(() => {
          pendentes.delete(id);
          reject(new Error(`O bridge não respondeu "${method}" em ${tempo} ms.`));
        }, tempo);
        pendentes.set(id, { resolve, reject, timer: t });
        enviar({ rpc: AGENT_RPC, id, method, params });
      });
    },
    subscribe(listener) {
      ouvintes.add(listener);
      return () => {
        ouvintes.delete(listener);
      };
    },
  };
}
