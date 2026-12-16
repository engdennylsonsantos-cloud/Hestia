/**
 * Seleção dos 2–3 modelos recomendados no topo da configuração (0.2.9 · E2).
 *
 * Só recomenda modelos que realmente vieram na lista do provedor (`GET /models`), nunca inventa ids.
 * Os restantes vão para "Mais modelos".
 */

import type { ChatModel } from './types.ts';

export type PerfilModelo = 'principal' | 'equilibrado' | 'rapido';

export interface ModeloRecomendado {
  readonly model: ChatModel;
  readonly perfil: PerfilModelo;
}

export interface ModelosSeparados {
  readonly recomendados: readonly ModeloRecomendado[];
  readonly outros: readonly ChatModel[];
}

interface RegraSlot {
  readonly perfil: PerfilModelo;
  readonly exatos: readonly string[];
  readonly prefixos?: readonly string[];
}

const SLOTS_POR_PROVEDOR: Readonly<Record<string, readonly RegraSlot[]>> = {
  opencode: [
    { perfil: 'principal', exatos: ['kimi-k3', 'kimi-k2.5', 'kimi-k2'], prefixos: ['kimi'] },
    { perfil: 'equilibrado', exatos: ['glm-5.4', 'glm-5', 'glm-4.7'], prefixos: ['glm'] },
    { perfil: 'rapido', exatos: ['deepseek-v4.1-flash', 'deepseek-v3.2', 'deepseek-chat'], prefixos: ['deepseek'] },
  ],
  openrouter: [
    {
      perfil: 'principal',
      exatos: ['anthropic/claude-sonnet-4', 'anthropic/claude-3.7-sonnet', 'anthropic/claude-3.5-sonnet'],
      prefixos: ['anthropic/claude-sonnet', 'anthropic/claude-3.5-sonnet'],
    },
    {
      perfil: 'equilibrado',
      exatos: ['openai/gpt-4.1', 'openai/gpt-4o'],
      prefixos: ['openai/gpt-4.1', 'openai/gpt-4o'],
    },
    {
      perfil: 'rapido',
      exatos: ['google/gemini-2.5-flash', 'deepseek/deepseek-chat', 'openai/gpt-4o-mini'],
      prefixos: ['google/gemini-2.5-flash', 'deepseek/deepseek-chat', 'openai/gpt-4o-mini'],
    },
  ],
  openai: [
    { perfil: 'principal', exatos: ['gpt-4.1', 'gpt-4o'], prefixos: ['gpt-4.1', 'gpt-4o'] },
    { perfil: 'equilibrado', exatos: ['o4-mini', 'o3-mini'], prefixos: ['o4-mini', 'o3-mini'] },
    { perfil: 'rapido', exatos: ['gpt-4.1-mini', 'gpt-4o-mini'], prefixos: ['gpt-4.1-mini', 'gpt-4o-mini'] },
  ],
  deepseek: [
    { perfil: 'principal', exatos: ['deepseek-reasoner'], prefixos: ['deepseek-reasoner'] },
    { perfil: 'equilibrado', exatos: ['deepseek-chat'], prefixos: ['deepseek-chat'] },
  ],
  gemini: [
    { perfil: 'principal', exatos: ['gemini-2.5-pro'], prefixos: ['gemini-2.5-pro', 'models/gemini-2.5-pro'] },
    { perfil: 'equilibrado', exatos: ['gemini-2.5-flash'], prefixos: ['gemini-2.5-flash', 'models/gemini-2.5-flash'] },
    { perfil: 'rapido', exatos: ['gemini-2.0-flash'], prefixos: ['gemini-2.0-flash', 'models/gemini-2.0-flash'] },
  ],
  groq: [
    { perfil: 'principal', exatos: ['llama-3.3-70b-versatile'], prefixos: ['llama-3.3-70b'] },
    { perfil: 'equilibrado', exatos: ['qwen-qwq-32b', 'qwen/qwen3-32b'], prefixos: ['qwen'] },
    { perfil: 'rapido', exatos: ['llama-3.1-8b-instant'], prefixos: ['llama-3.1-8b'] },
  ],
  mistral: [
    { perfil: 'principal', exatos: ['mistral-large-latest'], prefixos: ['mistral-large'] },
    { perfil: 'equilibrado', exatos: ['mistral-medium-latest'], prefixos: ['mistral-medium'] },
    { perfil: 'rapido', exatos: ['mistral-small-latest'], prefixos: ['mistral-small'] },
  ],
};

function chaveProvedor(baseUrl?: string | null, provider?: string | null): string | null {
  const texto = `${baseUrl ?? ''} ${provider ?? ''}`.toLowerCase();
  if (texto.includes('opencode')) return 'opencode';
  if (texto.includes('openrouter')) return 'openrouter';
  if (texto.includes('generativelanguage.googleapis.com') || texto.includes('gemini')) return 'gemini';
  if (texto.includes('groq')) return 'groq';
  if (texto.includes('deepseek')) return 'deepseek';
  if (texto.includes('mistral')) return 'mistral';
  if (texto.includes('api.openai.com') || /\bopenai\b/.test(texto)) return 'openai';
  return null;
}

function escolherParaSlot(
  modelos: readonly ChatModel[],
  usados: Set<string>,
  regra: RegraSlot,
): ChatModel | undefined {
  for (const id of regra.exatos) {
    const achado = modelos.find((m) => !usados.has(m.id) && m.id.toLowerCase() === id);
    if (achado) return achado;
  }
  for (const pref of regra.prefixos ?? []) {
    const achado = modelos.find((m) => !usados.has(m.id) && m.id.toLowerCase().startsWith(pref));
    if (achado) return achado;
  }
  return undefined;
}

const PERFIS: readonly PerfilModelo[] = ['principal', 'equilibrado', 'rapido'];

export function separarModelosRecomendados(
  modelos: readonly ChatModel[],
  baseUrl?: string | null,
  provider?: string | null,
): ModelosSeparados {
  if (modelos.length === 0) return { recomendados: [], outros: [] };
  const chave = chaveProvedor(baseUrl, provider);
  const regras = chave ? SLOTS_POR_PROVEDOR[chave] : undefined;
  const recomendados: ModeloRecomendado[] = [];
  const usados = new Set<string>();

  if (regras) {
    for (const regra of regras) {
      if (recomendados.length >= 3) break;
      const achado = escolherParaSlot(modelos, usados, regra);
      if (achado) {
        usados.add(achado.id);
        recomendados.push({ model: achado, perfil: regra.perfil });
      }
    }
  }

  // Fallback para provedores locais/custom ou quando nenhuma regra casou com os ids recebidos.
  if (recomendados.length === 0) {
    for (let i = 0; i < modelos.length && recomendados.length < 3; i++) {
      const m = modelos[i];
      if (!m || usados.has(m.id)) continue;
      usados.add(m.id);
      recomendados.push({ model: m, perfil: PERFIS[recomendados.length] ?? 'rapido' });
    }
  }

  const outros = modelos.filter((m) => !usados.has(m.id));
  return { recomendados, outros };
}
