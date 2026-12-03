/**
 * Gera miniaturas compactas (`160×90` WebP/JPEG `data:image/...`) das cenas salvas a partir do
 * último quadro RGBA8 já desenhado no canal da prévia (`G-video`).
 *
 * Fica fora de `apps/web/src/render/` e `ui/render/` para respeitar o portão de contratos
 * (`check-render-contracts.mjs`), operando exclusivamente sobre os bytes já recebidos do backend.
 */

import { ultimoQuadroPrevia } from '../render/present/controlador.ts';
import { invokeDoViewport, type ObterInvokeViewport } from '../render/viewport/enviarViewportRect.ts';
import { renderNativo } from './recursos.ts';

export const MINIATURA_CENA_LARGURA = 160;
export const MINIATURA_CENA_ALTURA = 90;

/**
 * Redimensiona o buffer RGBA8 de entrada (`srcWidth × srcHeight`) para `dstWidth × dstHeight`
 * usando amostragem por área média 2×2/bilinear leve. Função pura (sem DOM).
 */
export function reamostrarRgba(
  src: Uint8Array,
  srcWidth: number,
  srcHeight: number,
  dstWidth = MINIATURA_CENA_LARGURA,
  dstHeight = MINIATURA_CENA_ALTURA,
): Uint8ClampedArray | null {
  if (
    srcWidth <= 0 ||
    srcHeight <= 0 ||
    dstWidth <= 0 ||
    dstHeight <= 0 ||
    src.length < srcWidth * srcHeight * 4
  ) {
    return null;
  }
  const out = new Uint8ClampedArray(dstWidth * dstHeight * 4);
  for (let y = 0; y < dstHeight; y += 1) {
    const sy = ((y + 0.5) * srcHeight) / dstHeight - 0.5;
    const y0 = Math.max(0, Math.min(srcHeight - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcHeight - 1, y0 + 1));
    const fy = sy - y0;
    for (let x = 0; x < dstWidth; x += 1) {
      const sx = ((x + 0.5) * srcWidth) / dstWidth - 0.5;
      const x0 = Math.max(0, Math.min(srcWidth - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcWidth - 1, x0 + 1));
      const fx = sx - x0;
      const i00 = (y0 * srcWidth + x0) * 4;
      const i10 = (y0 * srcWidth + x1) * 4;
      const i01 = (y1 * srcWidth + x0) * 4;
      const i11 = (y1 * srcWidth + x1) * 4;
      const dst = (y * dstWidth + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const a = (src[i00 + c] ?? 0) * (1 - fx) + (src[i10 + c] ?? 0) * fx;
        const b = (src[i01 + c] ?? 0) * (1 - fx) + (src[i11 + c] ?? 0) * fx;
        out[dst + c] = Math.round(a * (1 - fy) + b * fy);
      }
      out[dst + 3] = 255;
    }
  }
  return out;
}

/**
 * RGBA8 já em `160×90` → `data:image/webp` (ou JPEG se o navegador não gerar WebP). `undefined` sem
 * DOM/canvas. Compartilhada pelo último quadro da web e pela vista nativa (r14/FP-11).
 */
export function codificarMiniatura(pixels: Uint8ClampedArray): string | undefined {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc || typeof doc.createElement !== 'function') return undefined;
  try {
    const canvas = doc.createElement('canvas');
    canvas.width = MINIATURA_CENA_LARGURA;
    canvas.height = MINIATURA_CENA_ALTURA;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ImageData === 'undefined') return undefined;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), MINIATURA_CENA_LARGURA, MINIATURA_CENA_ALTURA), 0, 0);
    const webp = canvas.toDataURL('image/webp', 0.72);
    if (webp.startsWith('data:image/webp')) return webp;
    const jpeg = canvas.toDataURL('image/jpeg', 0.76);
    return jpeg.startsWith('data:image/') ? jpeg : undefined;
  } catch {
    return undefined;
  }
}

/** Captura a miniatura compacta do último quadro da prévia, ou `undefined` sem DOM/frame válido. */
export function capturarMiniaturaDaPrevia(): string | undefined {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc || typeof doc.createElement !== 'function') return undefined;
  const quadro = ultimoQuadroPrevia();
  if (!quadro) return undefined;
  const pixels = reamostrarRgba(quadro.pixels, quadro.width, quadro.height, MINIATURA_CENA_LARGURA, MINIATURA_CENA_ALTURA);
  if (!pixels) return undefined;
  if (quadro.format === 'bgra8') {
    for (let i = 0; i < pixels.length; i += 4) {
      const b = pixels[i] ?? 0;
      pixels[i] = pixels[i + 2] ?? 0;
      pixels[i + 2] = b;
    }
  }
  return codificarMiniatura(pixels);
}

/** Comando Tauri (`render_nativo::render_miniatura_vista`). */
export const COMANDO_MINIATURA_VISTA = 'render_miniatura_vista';

/** RGBA8 em base64 (como o host devolve) → bytes; `null` se o tamanho não bate com `largura × altura`. */
export function decodificarRgbaBase64(base64: string, largura: number, altura: number): Uint8ClampedArray | null {
  if (typeof atob !== 'function') return null;
  try {
    const bin = atob(base64);
    if (bin.length !== largura * altura * 4) return null;
    const bytes = new Uint8ClampedArray(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export interface DependenciasMiniaturaVista {
  /** Default: `renderNativo()`. */
  nativo?: () => boolean;
  /** Default: o `invoke` do webview (`null` fora do Tauri). */
  obterInvoke?: ObterInvokeViewport;
  /** Default: `codificarMiniatura`. */
  codificar?: (pixels: Uint8ClampedArray) => string | undefined;
  /** Default: `capturarMiniaturaDaPrevia` (último quadro da web). */
  ultimoQuadro?: () => string | undefined;
}

/**
 * Miniatura da vista do Render para a cena salva (r14/FP-11). Com a prévia nativa não há quadro na
 * web: pede ao host (`render_miniatura_vista`, 160×90 já reamostrado). Sem o comando, com o host
 * devolvendo nada (janela escondida, quadro ainda preto) ou com resposta inválida, cai no último
 * quadro da web — que no modo nativo não existe, e a cena segue sem miniatura, como antes.
 * Nunca rejeita.
 */
export async function capturarMiniaturaDaVista(deps: DependenciasMiniaturaVista = {}): Promise<string | undefined> {
  const ultimoQuadro = deps.ultimoQuadro ?? capturarMiniaturaDaPrevia;
  if (!(deps.nativo ?? renderNativo)()) return ultimoQuadro();
  const invoke = (deps.obterInvoke ?? invokeDoViewport)();
  if (!invoke) return ultimoQuadro();
  try {
    const r = (await invoke(COMANDO_MINIATURA_VISTA, {
      largura: MINIATURA_CENA_LARGURA,
      altura: MINIATURA_CENA_ALTURA,
    })) as { width?: unknown; height?: unknown; rgba?: unknown } | null;
    if (r && typeof r.rgba === 'string' && r.width === MINIATURA_CENA_LARGURA && r.height === MINIATURA_CENA_ALTURA) {
      const pixels = decodificarRgbaBase64(r.rgba, MINIATURA_CENA_LARGURA, MINIATURA_CENA_ALTURA);
      const thumb = pixels ? (deps.codificar ?? codificarMiniatura)(pixels) : undefined;
      if (thumb) return thumb;
    }
  } catch {
    /* host sem o comando ou janela fechando: cai no último quadro */
  }
  return ultimoQuadro();
}
