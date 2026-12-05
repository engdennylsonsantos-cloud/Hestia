/**
 * Persistência do chat: uma thread por projeto.
 *
 * IndexedDB (`hestia-chat`) é o caminho principal; `localStorage` é o reserva quando o banco não existe, falha ou a
 * cota estoura. Nada aqui lança para a UI: leitura corrompida vira `null`, escrita recusada é ignorada (o chat segue
 * em memória). Nenhuma chave de modelo é guardada — só as mensagens que o humano já vê.
 */

import { CHAT_LIMITS, type ChatImage, type ChatMessage, type ChatRole, type ChatThread } from './types.ts';

const DB_NAME = 'hestia-chat';
const DB_VERSION = 1;
const STORE = 'threads';
const LOCAL_PREFIX = 'hestia.chat.thread.';

/** O mínimo de `Storage` usado (permite memória nos testes). */
export interface ChatStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ChatPersistence {
  load(projectId: string): Promise<ChatThread | null>;
  save(thread: ChatThread): Promise<void>;
  clear(projectId: string): Promise<void>;
}

export interface ChatPersistenceOptions {
  /** `null` desliga o IndexedDB (força o `localStorage`). */
  readonly idb?: IDBFactory | null;
  /** `null` desliga o reserva local. */
  readonly storage?: ChatStorage | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const PAPEIS: readonly ChatRole[] = ['system', 'user', 'assistant'];

function normalizarImagem(v: unknown): ChatImage | null {
  if (!isRecord(v) || v.mime !== 'image/png' || typeof v.base64 !== 'string') return null;
  if (v.base64.length === 0 || v.base64.length > CHAT_LIMITS.maxImageBase64) return null;
  const imagem: { mime: 'image/png'; base64: string; width?: number; height?: number } = { mime: 'image/png', base64: v.base64 };
  if (typeof v.width === 'number' && Number.isFinite(v.width)) imagem.width = v.width;
  if (typeof v.height === 'number' && Number.isFinite(v.height)) imagem.height = v.height;
  return imagem;
}

function normalizarMensagem(v: unknown): ChatMessage | null {
  if (!isRecord(v)) return null;
  const id = typeof v.id === 'string' && v.id.length > 0 && v.id.length <= 128 ? v.id : null;
  const role = PAPEIS.find((p) => p === v.role);
  if (!id || !role || typeof v.text !== 'string') return null;
  const teto = role === 'assistant' ? CHAT_LIMITS.maxReplyChars : CHAT_LIMITS.maxMessageChars;
  const at = typeof v.at === 'number' && Number.isFinite(v.at) && v.at > 0 ? v.at : Date.now();
  const imagens = Array.isArray(v.images)
    ? v.images.slice(0, CHAT_LIMITS.maxImages).map(normalizarImagem).filter((i): i is ChatImage => i !== null)
    : [];
  return {
    id,
    role,
    text: v.text.slice(0, teto),
    at,
    ...(imagens.length ? { images: imagens } : {}),
  };
}

/** Aceita só o que o contrato promete; qualquer outra coisa é descartada. */
export function normalizarThread(v: unknown, projectId: string): ChatThread | null {
  if (!isRecord(v) || typeof v.id !== 'string' || v.id.length === 0) return null;
  if (v.projectId !== projectId) return null;
  const mensagens = Array.isArray(v.messages)
    ? v.messages.map(normalizarMensagem).filter((m): m is ChatMessage => m !== null)
    : [];
  const title = typeof v.title === 'string' && v.title.trim() ? v.title.trim().slice(0, 200) : 'Conversa';
  const updatedAt = typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now();
  return { id: v.id.slice(0, 128), projectId, title, messages: mensagens, updatedAt };
}

/** Só no navegador: em Node (testes) `window` não existe e nem toca no `localStorage` experimental. */
function armazenamentoPadrao(): ChatStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createChatPersistence(options: ChatPersistenceOptions = {}): ChatPersistence {  const idb = options.idb !== undefined ? options.idb : typeof indexedDB === 'undefined' ? null : indexedDB;
  const storage = options.storage !== undefined ? options.storage : armazenamentoPadrao();
  let banco: Promise<IDBDatabase | null> | null = null;

  const abrirBanco = (): Promise<IDBDatabase | null> => {
    if (!idb) return Promise.resolve(null);
    if (banco) return banco;
    banco = new Promise<IDBDatabase | null>((resolve) => {
      let concluido = false;
      const fim = (db: IDBDatabase | null): void => {
        if (concluido) return;
        concluido = true;
        resolve(db);
      };
      try {
        const pedido = idb.open(DB_NAME, DB_VERSION);
        pedido.onupgradeneeded = () => {
          const db = pedido.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'projectId' });
        };
        pedido.onsuccess = () => fim(pedido.result);
        pedido.onerror = () => fim(null);
        pedido.onblocked = () => fim(null);
      } catch {
        fim(null);
      }
    });
    return banco;
  };

  const lerBanco = async (projectId: string): Promise<unknown> => {
    const db = await abrirBanco();
    if (!db) return null;
    return new Promise<unknown>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const pedido = tx.objectStore(STORE).get(projectId);
        pedido.onsuccess = () => resolve(pedido.result ?? null);
        pedido.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  };

  const gravarBanco = async (thread: ChatThread): Promise<boolean> => {
    const db = await abrirBanco();
    if (!db) return false;
    return new Promise<boolean>((resolve) => {
      let concluido = false;
      const fim = (ok: boolean): void => {
        if (concluido) return;
        concluido = true;
        resolve(ok);
      };
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.oncomplete = () => fim(true);
        tx.onerror = () => fim(false);
        tx.onabort = () => fim(false);
        tx.objectStore(STORE).put(thread);
      } catch {
        fim(false);
      }
    });
  };

  const apagarBanco = async (projectId: string): Promise<boolean> => {
    const db = await abrirBanco();
    if (!db) return false;
    return new Promise<boolean>((resolve) => {
      let concluido = false;
      const fim = (ok: boolean): void => {
        if (concluido) return;
        concluido = true;
        resolve(ok);
      };
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.oncomplete = () => fim(true);
        tx.onerror = () => fim(false);
        tx.onabort = () => fim(false);
        tx.objectStore(STORE).delete(projectId);
      } catch {
        fim(false);
      }
    });
  };

  const lerLocal = (projectId: string): unknown => {
    if (!storage) return null;
    try {
      const bruto = storage.getItem(LOCAL_PREFIX + projectId);
      return bruto === null ? null : (JSON.parse(bruto) as unknown);
    } catch {
      return null;
    }
  };

  const gravarLocal = (thread: ChatThread): void => {
    if (!storage) return;
    try {
      storage.setItem(LOCAL_PREFIX + thread.projectId, JSON.stringify(thread));
    } catch {
      // Cota cheia ou armazenamento bloqueado: a conversa continua só em memória.
    }
  };

  const apagarLocal = (projectId: string): void => {
    if (!storage) return;
    try {
      storage.removeItem(LOCAL_PREFIX + projectId);
    } catch {
      // Nada a fazer: sem armazenamento não há cópia para apagar.
    }
  };

  return {
    async load(projectId) {
      const doBanco = normalizarThread(await lerBanco(projectId), projectId);
      const local = normalizarThread(lerLocal(projectId), projectId);
      if (doBanco && local) return local.updatedAt > doBanco.updatedAt ? local : doBanco;
      return doBanco ?? local;
    },
    async save(thread) {
      const ok = await gravarBanco(thread);
      if (!ok) gravarLocal(thread);
    },
    async clear(projectId) {
      await apagarBanco(projectId);
      apagarLocal(projectId);
    },
  };
}
