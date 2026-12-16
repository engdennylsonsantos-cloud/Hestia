import { describe, expect, it } from 'vitest';
import { separarModelosRecomendados } from './recomendados.ts';
import type { ChatModel } from './types.ts';

const lista = (...ids: string[]): ChatModel[] => ids.map((id) => ({ id }));

describe('separarModelosRecomendados', () => {
  it('destaca kimi-k3, glm-5.4 e deepseek-v4.1-flash no OpenCode Go e move o resto para outros', () => {
    const { recomendados, outros } = separarModelosRecomendados(
      lista('alpha-1', 'deepseek-v4.1-flash', 'glm-5.4', 'kimi-k3', 'qwen-3-coder', 'zeta-2'),
      'https://opencode.ai/zen/go/v1',
      'OpenCode Go',
    );
    expect(recomendados.map((r) => [r.model.id, r.perfil])).toEqual([
      ['kimi-k3', 'principal'],
      ['glm-5.4', 'equilibrado'],
      ['deepseek-v4.1-flash', 'rapido'],
    ]);
    expect(outros.map((m) => m.id)).toEqual(['alpha-1', 'qwen-3-coder', 'zeta-2']);
  });

  it('nunca inventa ids ausentes e respeita os modelos reais da OpenAI e OpenRouter', () => {
    const oa = separarModelosRecomendados(
      lista('gpt-3.5-turbo', 'gpt-4o', 'gpt-4o-mini', 'o1-preview'),
      'https://api.openai.com/v1',
    );
    expect(oa.recomendados.map((r) => r.model.id)).toEqual(['gpt-4o', 'gpt-4o-mini']);
    expect(oa.outros.map((m) => m.id)).toEqual(['gpt-3.5-turbo', 'o1-preview']);

    const or = separarModelosRecomendados(
      lista('anthropic/claude-3.5-sonnet', 'meta-llama/llama-3', 'openai/gpt-4o', 'google/gemini-2.5-flash'),
      'https://openrouter.ai/api/v1',
    );
    expect(or.recomendados.map((r) => r.model.id)).toEqual([
      'anthropic/claude-3.5-sonnet',
      'openai/gpt-4o',
      'google/gemini-2.5-flash',
    ]);
    expect(or.outros.map((m) => m.id)).toEqual(['meta-llama/llama-3']);
  });

  it('suporta Gemini e provedor genérico/local mantendo no máximo 3 recomendados', () => {
    const gem = separarModelosRecomendados(
      lista('gemini-1.5-pro', 'gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'),
      'https://generativelanguage.googleapis.com/v1beta/openai',
    );
    expect(gem.recomendados.map((r) => r.model.id)).toEqual(['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.0-flash']);
    expect(gem.outros.map((m) => m.id)).toEqual(['gemini-1.5-pro']);

    const local = separarModelosRecomendados(
      lista('llama3.2', 'mistral', 'phi4', 'qwen2.5'),
      'http://127.0.0.1:11434/v1',
    );
    expect(local.recomendados.map((r) => r.model.id)).toEqual(['llama3.2', 'mistral', 'phi4']);
    expect(local.outros.map((m) => m.id)).toEqual(['qwen2.5']);
  });

  it('lida com listas vazias ou pequenas sem duplicar', () => {
    expect(separarModelosRecomendados([], 'https://api.openai.com/v1')).toEqual({ recomendados: [], outros: [] });
    const um = separarModelosRecomendados(lista('custom-1'), 'http://localhost:1234/v1');
    expect(um.recomendados.map((r) => r.model.id)).toEqual(['custom-1']);
    expect(um.outros).toEqual([]);
  });
});
