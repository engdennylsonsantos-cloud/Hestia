import type { Lang } from './i18n.ts';
import { ribbonTxt } from '../ui/ribbon/i18n-extra.ts';

/**
 * Interruptores de recursos da versão. Um recurso desligado aqui continua no código, mas não tem entrada na interface
 * e não consome nada em segundo plano.
 */

/**
 * A versão 0.2.7 saiu com ele DESLIGADO; a 0.2.8 o liga (caminho ws; a prévia nativa continua desligada).
 * A versão 0.2.7 sai com ele DESLIGADO; a 0.2.8 volta a ligá-lo mudando só esta constante.
 */
export const RENDER_HABILITADO = true;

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

/**
 * O que o HOST respondeu no `render_spawn`: `true` = render embutido com janela nativa; `false` = caiu no sidecar
 * (WebSocket/canvas); `null` = ainda não sabe. A opção da interface só vale enquanto o host não disser `false`:
 * app com `RENDER_NATIVO_HABILITADO` mas sem a feature `render-nativo`/`HESTIA_RENDER_NATIVO=1` deixava a área
 * nativa vazia e o primeiro frame nunca chegava (timeout de 60 s).
 */
let hostNativo: boolean | null = null;
const ouvintesNativo = new Set<() => void>();

/** A área de render usa a superfície nativa da janela (em vez do canvas)? */
export function renderNativo(): boolean {
  return (sobrescritaNativaDeTeste ?? RENDER_NATIVO_HABILITADO) && hostNativo !== false;
}

/** Registra o modo que o host realmente subiu (`null` = desconhecido, volta a valer só a opção). */
export function definirHostNativo(valor: boolean | null): void {
  if (hostNativo === valor) return;
  hostNativo = valor;
  for (const ouvinte of [...ouvintesNativo]) ouvinte();
}

/** Assinatura de mudança de `renderNativo()` (para `useSyncExternalStore`). */
export function assinarRenderNativo(ouvinte: () => void): () => void {
  ouvintesNativo.add(ouvinte);
  return () => {
    ouvintesNativo.delete(ouvinte);
  };
}

/** Só teste: força o valor de `renderNativo` (`null` volta ao valor da constante). */
export function definirRenderNativoParaTeste(valor: boolean | null): void {
  sobrescritaNativaDeTeste = valor;
  hostNativo = null;
  for (const ouvinte of [...ouvintesNativo]) ouvinte();
}

/** Aviso dos botões e comandos do Render enquanto ele está desligado, no idioma ativo (traduzido pela tabela da faixa). */
export function avisoRenderEmBreve(lang: Lang): string {
  const pt = 'Render em tempo real chega na versão 0.2.9';
  if (lang === 'pt') return pt;
  if (lang === 'en') return 'Real-time render arrives in version 0.2.9';
  return ribbonTxt(pt, lang) ?? 'Real-time render arrives in version 0.2.9';
}
