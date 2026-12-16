/**
 * Presets de provedor OpenAI-compatible para o wizard do painel.
 *
 * Só preenchem URL base e um modelo inicial: a chave é digitada no painel e vai uma vez ao bridge (nunca é lembrada).
 * Provedor local (`local: true`) aceita chave vazia.
 */

export type ProvedorId = 'openai' | 'openrouter' | 'opencode' | 'ollama' | 'lmstudio' | 'custom';

export interface ProvedorPreset {
  readonly id: ProvedorId;
  readonly label: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly local: boolean;
}

const CUSTOM: ProvedorPreset = { id: 'custom', label: 'Custom', baseUrl: '', model: '', local: false };

export const PROVEDORES: readonly ProvedorPreset[] = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', local: false },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', local: false },
  { id: 'opencode', label: 'OpenCode Go', baseUrl: 'https://opencode.ai/zen/go/v1', model: 'deepseek-v4.1-flash', local: false },
  { id: 'ollama', label: 'Ollama (local)', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2', local: true },
  { id: 'lmstudio', label: 'LM Studio (local)', baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', local: true },
  CUSTOM,
];

export function presetDe(id: string): ProvedorPreset {
  return PROVEDORES.find((p) => p.id === id) ?? CUSTOM;
}

/** Qual preset corresponde a uma URL base lembrada (para reabrir o seletor no lugar certo). */
export function presetParaBaseUrl(baseUrl: string): ProvedorId {
  const alvo = baseUrl.trim().replace(/\/+$/, '');
  return PROVEDORES.find((p) => p.baseUrl !== '' && p.baseUrl === alvo)?.id ?? 'custom';
}
