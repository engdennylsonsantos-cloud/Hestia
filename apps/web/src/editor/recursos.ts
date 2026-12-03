import type { Lang } from './i18n.ts';
import { ribbonTxt } from '../ui/ribbon/i18n-extra.ts';

/**
 * Interruptores de recursos da versão. Um recurso desligado aqui continua no código, mas não tem entrada na interface
 * e não consome nada em segundo plano.
 */

/**
 * Render em tempo real (aba Render, galeria, sidecar, componentes opcionais).
 * A versão 0.2.7 sai com ele DESLIGADO; a 0.2.8 volta a ligá-lo mudando só esta constante.
 */
export const RENDER_HABILITADO = false;

/**
 * Render na superfície nativa da janela (r05): a interface reserva a área (`AreaRenderNativa` +
 * `render_viewport_rect`) em vez de apresentar pixels pela web. Desligado por padrão; ligado na
 * 0.2.8. Não confunda com `RENDER_HABILITADO`, que é o outro interruptor (a aba inteira).
 */
export const RENDER_NATIVO_HABILITADO = false;

let sobrescritaDeTeste: boolean | null = null;
let sobrescritaNativaDeTeste: boolean | null = null;

/** O Render está disponível nesta versão? Todo caminho que abre, aquece ou mostra o Render pergunta aqui. */
export function renderHabilitado(): boolean {
  return sobrescritaDeTeste ?? RENDER_HABILITADO;
}

/** Só teste: força o valor do interruptor (`null` volta ao valor da constante). */
export function definirRenderHabilitadoParaTeste(valor: boolean | null): void {
  sobrescritaDeTeste = valor;
}

/** A área de render usa a superfície nativa da janela (em vez do canvas)? */
export function renderNativo(): boolean {
  return sobrescritaNativaDeTeste ?? RENDER_NATIVO_HABILITADO;
}

/** Só teste: força o valor de `renderNativo` (`null` volta ao valor da constante). */
export function definirRenderNativoParaTeste(valor: boolean | null): void {
  sobrescritaNativaDeTeste = valor;
}

/** Aviso dos botões e comandos do Render enquanto ele está desligado, no idioma ativo (traduzido pela tabela da faixa). */
export function avisoRenderEmBreve(lang: Lang): string {
  const pt = 'Render em tempo real chega na versão 0.2.8';
  if (lang === 'pt') return pt;
  if (lang === 'en') return 'Real-time render arrives in version 0.2.8';
  return ribbonTxt(pt, lang) ?? 'Real-time render arrives in version 0.2.8';
}
