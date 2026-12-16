import { describe, expect, it } from 'vitest';
import { createEmptyProject, emptyTitleBlock, makeWall, type Project, type Sheet, type SheetViewport, type Wall } from '@hestia/model';
import { sheetDxf } from './dxfSheet.ts';

const planVp = (over: Partial<SheetViewport> = {}): SheetViewport => ({
  id: 'v1',
  view: { kind: 'plan', levelId: 'lv_0' },
  at: { x: 20, y: 20 },
  size: { w: 200, h: 150 },
  scale: 100,
  ...over,
});

function projectWith(sheetOver: Partial<Sheet> = {}, vpOver: Partial<SheetViewport> = {}): Project {
  const p = createEmptyProject();
  const w = makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } });
  p.elements[w.id] = { ...w, order: 1 } as Wall;
  p.nextOrder = 2;
  p.sheets = [{
    id: 'sh1',
    number: 'A-101',
    name: 'Planta',
    size: 'A3',
    orientation: 'landscape',
    margin: 10,
    titleBlock: { ...emptyTitleBlock(), project: 'Casa', client: 'Cliente', author: 'Autor', date: '2026-10-30', revision: 'R0' },
    viewports: [planVp(vpOver)],
    ...sheetOver,
  }];
  return p;
}

/** Alturas (código 40) das entidades TEXT do DXF, por texto. */
function textHeights(dxf: string): Map<string, number[]> {
  const lines = dxf.split('\r\n');
  const out = new Map<string, number[]>();
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== 'TEXT' || lines[i - 1] !== '0') continue;
    let h: number | null = null;
    let text = '';
    for (let j = i + 1; j + 1 < lines.length && lines[j] !== '0'; j += 2) {
      if (lines[j] === '40') h = Number(lines[j + 1]);
      else if (lines[j] === '1') text = lines[j + 1]!;
    }
    if (h !== null) out.set(text, [...(out.get(text) ?? []), h]);
  }
  return out;
}

describe('rótulo de vista no DXF da prancha', () => {
  it('sai com o mesmo rótulo configurado (abaixo, tamanhos e número)', () => {
    const dxf = sheetDxf(projectWith(
      { viewLabel: { scalePosition: 'below', nameSizeMm: 3, scaleSizeMm: 1.8, numberSizeMm: 2.2, showNumber: true, showScale: true } },
      { number: 'A-7' },
    ), 'sh1', { units: 'mm' });
    const h = textHeights(dxf);
    // O DXF R2000 escapa o acento como \U+XXXX.
    expect(h.get('T\\U+00E9rreo')).toContain(3);
    expect(h.get('1:100')).toContain(1.8);
    expect(h.get('A-7')).toContain(2.2);
  });

  it('ocultar a escala e o número tira os dois textos do DXF', () => {
    const dxf = sheetDxf(projectWith({ viewLabel: { showScale: false, showNumber: false } }), 'sh1', { units: 'mm' });
    const h = textHeights(dxf);
    expect(h.has('T\\U+00E9rreo')).toBe(true);
    expect(h.has('1:100')).toBe(false);
  });
});
