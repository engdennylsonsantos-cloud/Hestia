import { describe as suite, expect, it } from 'vitest';
import { presetDe, presetParaBaseUrl } from './presets.ts';

suite('presets de provedor', () => {
  it('preenchem a URL base e um modelo inicial', () => {
    expect(presetDe('openai')).toMatchObject({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' });
    expect(presetDe('openrouter')).toMatchObject({ baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' });
    expect(presetDe('ollama')).toMatchObject({ baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2', local: true });
    expect(presetDe('lmstudio')).toMatchObject({ baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', local: true });
  });

  it('Custom não preenche nada e é o destino de id desconhecido', () => {
    expect(presetDe('custom')).toMatchObject({ baseUrl: '', model: '', local: false });
    expect(presetDe('inexistente').id).toBe('custom');
  });

  it('reconhece a URL base lembrada, ignorando a barra final', () => {
    expect(presetParaBaseUrl(' http://127.0.0.1:11434/v1/ ')).toBe('ollama');
    expect(presetParaBaseUrl('https://meu-proxy.local/v1')).toBe('custom');
  });
});
