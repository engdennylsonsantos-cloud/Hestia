/**
 * Envio do retângulo da área de render ao app desktop (r05 — frente do render nativo).
 *
 * O web **reserva** a área: cada `ViewportRect` medido por `useViewportRect` vai para o host via
 * `invoke('render_viewport_rect', { rect })`, que posiciona a superfície wgpu na janela (pixels CSS
 * relativos à janela; o Rust aplica o DPR). Fora do Tauri (navegador) não há superfície nativa: a
 * função não faz nada.
 *
 * A ficha pedia `invoke` de `@tauri-apps/api`, que não é dependência deste repositório; segue-se a
 * convenção já canônica de `../portaTauri.ts` — o `invoke` do webview lido de `__TAURI__.core`
 * (Tauri v2 com `withGlobalTauri`) ou `__TAURI_INTERNALS__` — sem importar pacote novo.
 *
 * Fire-and-forget por contrato: falha do host (comando ausente em versão antiga, janela fechando)
 * nunca vira rejeição não tratada na interface; devolve apenas `false`.
 */

import type { ViewportRect } from './useViewportRect.ts';

type Invoke = (comando: string, args?: Record<string, unknown>) => Promise<unknown>;

interface JanelaTauri {
  __TAURI__?: { core?: { invoke?: Invoke } };
  __TAURI_INTERNALS__?: { invoke?: Invoke };
}

/** Nome do comando Tauri exposto pelo app desktop (r05). */
export const COMANDO_VIEWPORT_RECT = 'render_viewport_rect';

/** O `invoke` do webview; `null` fora da casca Tauri (mesma detecção de `portaTauri.ts`). */
export function invokeDoViewport(): Invoke | null {
  const janela = globalThis as JanelaTauri;
  const invoke = janela.__TAURI__?.core?.invoke ?? janela.__TAURI_INTERNALS__?.invoke;
  return typeof invoke === 'function' ? invoke : null;
}

/** Obtém o `invoke` (injetável em teste); default = detecção do webview. */
export type ObterInvokeViewport = () => Invoke | null;

/**
 * Envia o retângulo ao host. `true` quando o comando foi aceito; `false` fora do Tauri ou se o
 * host rejeitou (o chamador não precisa tratar nada — é a reserva de área, não dados de cena).
 */
export async function enviarViewportRect(
  rect: ViewportRect,
  obterInvoke: ObterInvokeViewport = invokeDoViewport,
): Promise<boolean> {
  const invoke = obterInvoke();
  if (!invoke) return false;
  try {
    await invoke(COMANDO_VIEWPORT_RECT, { rect });
    return true;
  } catch {
    return false;
  }
}
