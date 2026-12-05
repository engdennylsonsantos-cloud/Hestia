import { describe as suite, expect, it } from 'vitest';
import { createChatPersistence, normalizarThread, type ChatStorage } from './persistence.ts';
import type { ChatThread } from './types.ts';

class Memoria implements ChatStorage {
  readonly valores = new Map<string, string>();
  falharEscrita = false;

  getItem(key: string): string | null {
    return this.valores.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.falharEscrita) throw new Error('QuotaExceededError');
    this.valores.set(key, value);
  }

  removeItem(key: string): void {
    this.valores.delete(key);
  }
}

const thread: ChatThread = {
  id: 't1',
  projectId: 'p1',
  title: 'Conversa',
  updatedAt: 1_700_000_000_000,
  messages: [{ id: 'm1', role: 'user', text: 'oi', at: 1_700_000_000_000 }],
};

suite('persistência do chat', () => {
  it('guarda, carrega e limpa uma thread por projeto (memória)', async () => {
    const storage = new Memoria();
    const persistencia = createChatPersistence({ idb: null, storage });
    await persistencia.save(thread);
    const lida = await createChatPersistence({ idb: null, storage }).load('p1');
    expect(lida).toEqual(thread);
    expect(await persistencia.load('outro')).toBeNull();
    await persistencia.clear('p1');
    expect(await persistencia.load('p1')).toBeNull();
    expect(storage.valores.size).toBe(0);
  });

  it('lê JSON corrompido como vazio e não lança', async () => {
    const storage = new Memoria();
    storage.setItem('hestia.chat.thread.p1', '{quebrado');
    const persistencia = createChatPersistence({ idb: null, storage });
    await expect(persistencia.load('p1')).resolves.toBeNull();
  });

  it('é tolerante a cota/armazenamento bloqueado', async () => {
    const storage = new Memoria();
    storage.falharEscrita = true;
    const persistencia = createChatPersistence({ idb: null, storage });
    await expect(persistencia.save(thread)).resolves.toBeUndefined();
    await expect(persistencia.load('p1')).resolves.toBeNull();
    await expect(persistencia.clear('p1')).resolves.toBeUndefined();
  });

  it('sem IndexedDB nem localStorage, o chat segue em memória', async () => {
    const persistencia = createChatPersistence({ idb: null, storage: null });
    await expect(persistencia.save(thread)).resolves.toBeUndefined();
    await expect(persistencia.load('p1')).resolves.toBeNull();
  });

  it('descarta thread de outro projeto e mensagens fora do contrato', () => {
    expect(normalizarThread({ ...thread, projectId: 'p2' }, 'p1')).toBeNull();
    expect(normalizarThread({ id: '' }, 'p1')).toBeNull();
    expect(normalizarThread({ nada: true }, 'p1')).toBeNull();

    const normalizada = normalizarThread(
      {
        id: 't1',
        projectId: 'p1',
        title: '  ',
        updatedAt: 1,
        messages: [
          { id: 'ok', role: 'user', text: 'fica', at: 1 },
          { id: 'ruim', role: 'outro', text: 'sai', at: 1 },
          { role: 'assistant', text: 'sem id', at: 1 },
          { id: 'img', role: 'assistant', text: 'imagem', at: 1, images: [{ mime: 'image/png', base64: 'AAA' }, { mime: 'image/jpeg', base64: 'BBB' }] },
        ],
      },
      'p1',
    );
    expect(normalizada?.title).toBe('Conversa');
    expect(normalizada?.messages.map((m) => m.id)).toEqual(['ok', 'img']);
    expect(normalizada?.messages[1]?.images).toEqual([{ mime: 'image/png', base64: 'AAA' }]);
  });
});
