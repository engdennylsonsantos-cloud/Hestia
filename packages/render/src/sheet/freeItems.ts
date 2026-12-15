import type { SheetViewport } from '@hestia/model';
import { emptyParts, type SheetImage, type ViewportParts } from './types.ts';

/**
 * Itens livres da prancha (layout livre): texto e imagem são "vistas" como as outras, então mover, redimensionar,
 * alinhar, travar e desfazer usam a mesma infraestrutura das vistas. Aqui só o desenho, em mm de papel.
 */
const paperInk = '#16181c';
/** Largura média de um caractere (fração da altura), a mesma estimativa do restante da prancha. */
const CHAR_W = 0.6;
/** Espaçamento entre linhas (fração da altura do texto). */
const LINE_PITCH = 1.25;
/** Recuo do texto livre dentro da caixa (mm). */
const PAD_MM = 1;

/** Quebra o texto nas linhas que cabem em `widthMm`, respeitando as quebras do usuário. Palavra longa demais é cortada. */
export function wrapFreeText(text: string, sizeMm: number, widthMm: number): string[] {
  const perLine = Math.max(1, Math.floor(widthMm / (sizeMm * CHAR_W)));
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const word of para.split(' ')) {
      let w = word;
      while (w.length > perLine) {
        if (cur) {
          out.push(cur);
          cur = '';
        }
        out.push(w.slice(0, perLine));
        w = w.slice(perLine);
      }
      const next = cur ? `${cur} ${w}` : w;
      if (next.length > perLine && cur) {
        out.push(cur);
        cur = w;
      } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

/** Texto livre: linhas a partir do topo da caixa, alinhadas à esquerda, ao centro ou à direita. */
export function freeTextParts(v: Pick<SheetViewport, 'at' | 'size'>, view: { text: string; sizeMm: number; align?: 'left' | 'center' | 'right' }): ViewportParts {
  const out = emptyParts();
  const size = view.sizeMm;
  const inner = Math.max(size, v.size.w - PAD_MM * 2);
  const lines = wrapFreeText(view.text, size, inner);
  const align = view.align ?? 'left';
  lines.forEach((ln, i) => {
    const y = v.at.y + v.size.h - PAD_MM - size - i * size * LINE_PITCH;
    if (y < v.at.y - size) return;
    if (ln === '') return;
    const x = align === 'center' ? v.at.x + v.size.w / 2 : align === 'right' ? v.at.x + v.size.w - PAD_MM - ln.length * size * CHAR_W : v.at.x + PAD_MM;
    out.texts.push({ at: { x, y }, text: ln, sizeMm: size, rotation: 0, center: align === 'center', color: paperInk });
  });
  return out;
}

const sizeCache = new Map<string, { w: number; h: number } | null>();

/** Tamanho em pixels de uma imagem PNG ou JPEG em data URL (lendo só o cabeçalho); null se não der para ler. */
export function dataUrlImageSize(src: string): { w: number; h: number } | null {
  const hit = sizeCache.get(src);
  if (hit !== undefined) return hit;
  const r = readImageSize(src);
  if (sizeCache.size > 32) sizeCache.delete(sizeCache.keys().next().value as string);
  sizeCache.set(src, r);
  return r;
}

function readImageSize(src: string): { w: number; h: number } | null {
  const comma = src.indexOf(',');
  if (comma < 0) return null;
  let bin: string;
  try {
    bin = atob(src.slice(comma + 1));
  } catch {
    return null;
  }
  const b = (i: number): number => bin.charCodeAt(i);
  if (bin.length >= 24 && b(0) === 0x89 && bin.slice(1, 4) === 'PNG') {
    return { w: (b(16) << 24) | (b(17) << 16) | (b(18) << 8) | b(19), h: (b(20) << 24) | (b(21) << 16) | (b(22) << 8) | b(23) };
  }
  if (b(0) === 0xff && b(1) === 0xd8) {
    let i = 2;
    while (i + 9 < bin.length) {
      if (b(i) !== 0xff) {
        i++;
        continue;
      }
      const m = b(i + 1);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b(i + 5) << 8) | b(i + 6), w: (b(i + 7) << 8) | b(i + 8) };
      i += 2 + ((b(i + 2) << 8) | b(i + 3));
    }
  }
  return null;
}

/** Caixa da imagem ajustada dentro de `box` sem deformar, centrada; sem tamanho conhecido, preenche a caixa. */
export function fitImageBox(src: string, box: { x: number; y: number; w: number; h: number }): SheetImage {
  const px = dataUrlImageSize(src);
  if (!px || px.w <= 0 || px.h <= 0) return { at: { x: box.x, y: box.y }, w: box.w, h: box.h, src };
  const k = Math.min(box.w / px.w, box.h / px.h);
  const w = px.w * k;
  const h = px.h * k;
  return { at: { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2 }, w, h, src };
}

export function freeImageParts(v: Pick<SheetViewport, 'at' | 'size'>, view: { src: string }): ViewportParts {
  const out = emptyParts();
  out.images = [fitImageBox(view.src, { x: v.at.x, y: v.at.y, w: v.size.w, h: v.size.h })];
  return out;
}
