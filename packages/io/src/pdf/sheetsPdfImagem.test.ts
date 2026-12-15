import { describe, expect, it } from 'vitest';
import { exportSheetsPdf } from './sheetsPdf.ts';
import type { PdfSheet } from './types.ts';

const text = (b: Uint8Array): string => Array.from(b, (c) => String.fromCharCode(c)).join('');
const sheet = (images: NonNullable<PdfSheet['groups'][number]['images']>): PdfSheet => ({
  widthMm: 100, heightMm: 100, groups: [{ clip: null, fills: [], paths: [], texts: [], images }],
});
const rgb = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0]);

describe('imagem no PDF da prancha', () => {
  it('embute a imagem como XObject RGB e a posiciona em pontos', () => {
    const out = text(exportSheetsPdf([sheet([{ at: { x: 10, y: 20 }, w: 25.4, h: 25.4, src: 'a', pixels: { w: 2, h: 2, rgb } }])]));
    expect(out).toContain('/Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length 12');
    expect(out).toContain('/XObject << /Im0 7 0 R >>');
    expect(out).toContain('72.000 0 0 72.000 28.346 56.693 cm /Im0 Do');
    expect(out).toContain('%%EOF');
  });

  it('imagem sem pixels fica fora; sem imagens o PDF não muda', () => {
    const sem = text(exportSheetsPdf([sheet([{ at: { x: 0, y: 0 }, w: 5, h: 5, src: 'a' }])]));
    expect(sem).not.toContain('/XObject');
    expect(sem).not.toContain('Do');
    expect(text(exportSheetsPdf([sheet([])]))).toBe(sem);
  });

  it('duas páginas com imagem têm recursos próprios', () => {
    const one = sheet([{ at: { x: 0, y: 0 }, w: 5, h: 5, src: 'a', pixels: { w: 2, h: 2, rgb } }]);
    const out = text(exportSheetsPdf([one, one]));
    expect(out).toContain('/Im0 9 0 R');
    expect(out).toContain('/Im0 10 0 R');
  });
});
