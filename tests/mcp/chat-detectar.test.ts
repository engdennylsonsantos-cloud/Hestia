/** Seletor de modelos com chave salva e detecção do provedor só pela chave (provedor falso, sem rede). */
import { describe, expect, it } from 'vitest';
import { ChatService } from '../../tools/hestia-mcp/src/chat.ts';
import { ordemDeTentativa } from '../../tools/hestia-mcp/src/chatDetect.ts';
import { parseChatModelsRequest } from '../../tools/hestia-mcp/src/chatModels.ts';

interface Chamada {
  readonly url: string;
  readonly auth: string | undefined;
}

/** Provedor falso: cada host aceita só a sua chave; `/models` do OpenRouter é público e `/key` confere. */
function provedorFalso(chaves: Readonly<Record<string, string>>): { fetch: typeof fetch; chamadas: Chamada[] } {
  const chamadas: Chamada[] = [];
  const impl: typeof fetch = async (entrada, init) => {
    const url = String(entrada);
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
    chamadas.push({ url, auth });
    const host = new URL(url).host;
    const chaveCerta = chaves[host];
    const json = (corpo: unknown, status = 200): Response =>
      new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/key')) return auth === `Bearer ${chaveCerta}` ? json({ data: {} }) : json({ error: { message: 'x' } }, 401);
    if (url.endsWith('/models')) {
      const publico = host === 'openrouter.ai';
      if (!publico && auth !== `Bearer ${chaveCerta}`) return json({ error: { message: 'chave inválida' } }, 401);
      return json({ data: [{ id: `modelo-de-${host}`, owned_by: 'x' }, { id: 'outro' }] });
    }
    return json({}, 404);
  };
  return { fetch: impl, chamadas };
}

describe('chat.models com chave salva no bridge (a)', () => {
  it('sem apiKey usa a chave do ambiente na mesma base e a chave não aparece na resposta', async () => {
    const { fetch, chamadas } = provedorFalso({ 'api.exemplo.com': 'sk-env' });
    const s = new ChatService({
      env: { HESTIA_CHAT_API_KEY: 'sk-env', HESTIA_CHAT_BASE_URL: 'https://api.exemplo.com/v1' },
      fetch,
    });
    expect(s.info()).toMatchObject({ keyOnBridge: true, baseUrl: 'https://api.exemplo.com/v1', configured: false });
    const r = await s.listModels({});
    expect(r.models.map((m) => m.id)).toEqual(['modelo-de-api.exemplo.com', 'outro']);
    expect(JSON.stringify(r)).not.toContain('sk-env');
    expect(chamadas).toEqual([{ url: 'https://api.exemplo.com/v1/models', auth: 'Bearer sk-env' }]);
    const r2 = await s.listModels({ baseUrl: 'https://API.exemplo.com/v1/' });
    expect(r2.models).toHaveLength(2);
  });

  it('NÃO usa a chave salva em outra base', async () => {
    const { fetch, chamadas } = provedorFalso({});
    const s = new ChatService({
      env: { HESTIA_CHAT_API_KEY: 'sk-env', HESTIA_CHAT_BASE_URL: 'https://api.exemplo.com/v1' },
      fetch,
    });
    await expect(s.listModels({ baseUrl: 'https://outro.exemplo/v1' })).rejects.toBeTruthy();
    expect(chamadas[0]?.auth).toBeUndefined();
  });

  it('sem chave salva e sem apiKey pede a chave', async () => {
    const s = new ChatService({ env: {}, fetch: provedorFalso({}).fetch });
    expect(s.info().keyOnBridge).toBe(false);
    await expect(s.listModels({})).rejects.toMatchObject({ code: 'invalid_params' });
  });

  it('configure só com base e modelo reaproveita a chave salva da mesma base', async () => {
    const s = new ChatService({
      env: { HESTIA_CHAT_API_KEY: 'sk-env', HESTIA_CHAT_BASE_URL: 'https://api.exemplo.com/v1' },
      fetch: provedorFalso({}).fetch,
    });
    const r = s.configure({ baseUrl: 'https://api.exemplo.com/v1', model: 'm' });
    expect(r).toMatchObject({ configured: true, model: 'm', keyOnBridge: true });
  });
});

describe('detecção do provedor só pela chave (b)', () => {
  it('acha o provedor certo, devolve só ids/base/nome e guarda a chave presa à base para o configure', async () => {
    const { fetch, chamadas } = provedorFalso({ 'api.deepseek.com': 'sk-deep' });
    const s = new ChatService({ env: {}, fetch });
    const r = await s.listModels({ apiKey: 'sk-deep' });
    expect(r).toMatchObject({ baseUrl: 'https://api.deepseek.com/v1', provider: 'DeepSeek' });
    expect(r.models.map((m) => m.id)).toContain('modelo-de-api.deepseek.com');
    expect(JSON.stringify(r)).not.toContain('sk-deep');
    // Só hosts conhecidos, em ordem, parando no primeiro que aceita.
    const hosts = chamadas.map((c) => new URL(c.url).host);
    expect(hosts).toEqual(['opencode.ai', 'opencode.ai', 'openrouter.ai', 'api.openai.com', 'api.deepseek.com']);
    const cfg = s.configure({ baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' });
    expect(cfg).toMatchObject({ configured: true, keyOnBridge: true, provider: 'DeepSeek' });
  });

  it('a chave detectada para uma base não vai para outra no configure', async () => {
    const { fetch } = provedorFalso({ 'api.deepseek.com': 'sk-deep' });
    const s = new ChatService({ env: {}, fetch });
    await s.listModels({ apiKey: 'sk-deep' });
    const cfg = s.configure({ baseUrl: 'https://outra.exemplo/v1', model: 'm' });
    expect(cfg.keyOnBridge).toBe(false);
  });

  it('OpenRouter é confirmado por GET /key (o /models é público)', async () => {
    const { fetch, chamadas } = provedorFalso({ 'openrouter.ai': 'sk-or-v1-abc' });
    const s = new ChatService({ env: {}, fetch });
    const r = await s.listModels({ apiKey: 'sk-or-v1-abc' });
    expect(r.provider).toBe('OpenRouter');
    expect(chamadas[0]?.url).toBe('https://openrouter.ai/api/v1/key');
    // Chave errada nunca é "detectada" no OpenRouter só porque o /models responde.
    await expect(s.listModels({ apiKey: 'sk-qualquer' })).rejects.toMatchObject({ code: 'invalid_params' });
  });

  it('o prefixo da chave põe o provedor provável primeiro', () => {
    expect(ordemDeTentativa('sk-or-v1-x')[0]?.label).toBe('OpenRouter');
    expect(ordemDeTentativa('gsk_abc')[0]?.label).toBe('Groq');
    expect(ordemDeTentativa('AIzaX')[0]?.label).toBe('Gemini');
    expect(ordemDeTentativa('sk-xyz')[0]?.label).toBe('OpenCode Go');
  });

  it('chave que nenhum provedor aceita vira erro claro sem a chave', async () => {
    const s = new ChatService({ env: {}, fetch: provedorFalso({}).fetch });
    const erro = await s.listModels({ apiKey: 'sk-segredo-xyz' }).catch((e: Error) => e);
    expect(erro).toBeInstanceOf(Error);
    expect((erro as Error).message).toMatch(/endereço personalizado/);
    expect((erro as Error).message).not.toContain('sk-segredo-xyz');
  });

  it('endereço personalizado (avançado) continua valendo e o envelope aceita só chave', () => {
    expect(parseChatModelsRequest({ apiKey: 'k' })).toEqual({ apiKey: 'k' });
    expect(parseChatModelsRequest({})).toEqual({});
    expect(parseChatModelsRequest({ baseUrl: 'https://x.exemplo/v1/' })).toEqual({ baseUrl: 'https://x.exemplo/v1' });
  });
});
