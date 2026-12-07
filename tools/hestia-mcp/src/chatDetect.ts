/**
 * Detecção do provedor a partir só da chave (painel "só cole a chave").
 *
 * Tenta, UM por vez e em HTTPS, as bases OpenAI-compatible conhecidas; o primeiro que aceitar a chave vence. A chave
 * só é enviada a estes hosts fixos (nunca a um endereço vindo do app) e nunca volta ao app: o resultado tem apenas a
 * base, o nome do provedor e os ids dos modelos. Chaves com prefixo característico (`sk-or-`, `gsk_`, `AIza`) tentam
 * o provedor provável primeiro, para a chave passar pelo menor número de hosts.
 */

import type { ChatModelsResult } from '../../../packages/action-api/src/chat.ts';
import { ActionError } from '../../../packages/action-api/src/types.ts';
import { baseCanonica } from './chatConfig.ts';
import { listarModelos } from './chatModels.ts';

export interface ProvedorConhecido {
  readonly id: string;
  readonly label: string;
  readonly base: string;
  /** `/models` é público: a chave só se confirma por `GET {base}/key`. */
  readonly verificaPorKey?: boolean;
  /** Prefixo característico da chave, para tentar este provedor primeiro. */
  readonly prefixo?: string;
}

export const PROVEDORES_CONHECIDOS: readonly ProvedorConhecido[] = [
  { id: 'opencode-go', label: 'OpenCode Go', base: 'https://opencode.ai/zen/go/v1' },
  { id: 'opencode-zen', label: 'OpenCode Zen', base: 'https://opencode.ai/zen/v1' },
  { id: 'openrouter', label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', verificaPorKey: true, prefixo: 'sk-or-' },
  { id: 'openai', label: 'OpenAI', base: 'https://api.openai.com/v1' },
  { id: 'deepseek', label: 'DeepSeek', base: 'https://api.deepseek.com/v1' },
  { id: 'groq', label: 'Groq', base: 'https://api.groq.com/openai/v1', prefixo: 'gsk_' },
  { id: 'mistral', label: 'Mistral', base: 'https://api.mistral.ai/v1' },
  { id: 'gemini', label: 'Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', prefixo: 'AIza' },
];

/** Nome amigável de uma base conhecida (ou `undefined`). */
export function provedorDaBase(base: string): ProvedorConhecido | undefined {
  const alvo = baseCanonica(base);
  return PROVEDORES_CONHECIDOS.find((p) => baseCanonica(p.base) === alvo);
}

const TIMEOUT_CHAVE_MS = 8_000;

/** Ordem de tentativa: o provedor pelo prefixo da chave primeiro, depois a ordem do catálogo. */
export function ordemDeTentativa(chave: string): readonly ProvedorConhecido[] {
  const provavel = PROVEDORES_CONHECIDOS.filter((p) => p.prefixo !== undefined && chave.startsWith(p.prefixo));
  return [...provavel, ...PROVEDORES_CONHECIDOS.filter((p) => !provavel.includes(p))];
}

async function chaveValida(base: string, chave: string, fetchImpl: typeof globalThis.fetch): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_CHAVE_MS);
  try {
    const r = await fetchImpl(`${base}/key`, {
      method: 'GET',
      headers: { accept: 'application/json', authorization: `Bearer ${chave}` },
      signal: controller.signal,
    });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface ProvedorDetectado extends ChatModelsResult {
  readonly baseUrl: string;
  readonly provider: string;
}

/** Descobre o provedor da chave. Sem acerto, erro claro (sem a chave) apontando o endereço personalizado. */
export async function detectarProvedor(chave: string, fetchImpl: typeof globalThis.fetch): Promise<ProvedorDetectado> {
  if (!chave.trim()) throw new ActionError('invalid_params', 'cole a chave da IA para detectar o provedor');
  for (const candidato of ordemDeTentativa(chave)) {
    if (candidato.verificaPorKey && !(await chaveValida(candidato.base, chave, fetchImpl))) continue;
    try {
      const { models } = await listarModelos({ baseUrl: candidato.base, apiKey: chave }, fetchImpl);
      if (models.length === 0) continue;
      return { models, baseUrl: candidato.base, provider: candidato.label };
    } catch {
      // Recusou (401/403), fora do ar ou formato diferente: tenta o próximo.
    }
  }
  throw new ActionError(
    'invalid_params',
    'não reconheci essa chave em nenhum provedor conhecido (OpenCode, OpenRouter, OpenAI, DeepSeek, Groq, Mistral, ' +
      'Gemini). Confira a chave ou use "avançado: endereço personalizado".',
  );
}
