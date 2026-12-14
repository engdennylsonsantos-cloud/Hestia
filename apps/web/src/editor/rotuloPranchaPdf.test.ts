import { describe, expect, it } from 'vitest';
import { createEmptyProject, emptyTitleBlock, makeWall, type Project, type Sheet, type SheetViewport, type Wall } from '@hestia/model';
import { buildSheetDrawList } from '@hestia/render';
import { exportSheetsPdf } from '@hestia/io';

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

const pdfText = (p: Project): string => {
  const list = buildSheetDrawList(p, 'sh1', 'pt')!;
  const bytes = exportSheetsPdf([list], p.name, 'pt');
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
};

describe('rótulo de vista no PDF da prancha', () => {
  it('projeto novo sai com o nome e a escala abaixo, em tamanhos diferentes', () => {
    const pdf = pdfText(projectWith());
    expect(pdf).toContain('(T\\351rreo) Tj');
    expect(pdf).toContain('(1:100) Tj');
    // 2,5 mm = 7,087 pt (nome) e 2,0 mm = 5,669 pt (escala).
    expect(pdf).toContain('/F1 7.087 Tf');
    expect(pdf).toContain('/F1 5.669 Tf');
  });

  it('configuração da prancha chega ao PDF: escala ao lado, tamanhos próprios e número', () => {
    const pdf = pdfText(projectWith(
      { viewLabel: { scalePosition: 'beside', nameSizeMm: 4, scaleSizeMm: 2.5, numberSizeMm: 3, showNumber: true, showScale: true, rule: false } },
      { number: 'A-7' },
    ));
    expect(pdf).toContain('(A-7) Tj');
    expect(pdf).toContain('(T\\351rreo) Tj');
    expect(pdf).toContain('(1:100) Tj');
    // 4 mm = 11,339 pt (nome), 2,5 mm = 7,087 pt (escala) e 3 mm = 8,504 pt (número).
    expect(pdf).toContain('/F1 11.339 Tf');
    expect(pdf).toContain('/F1 7.087 Tf');
    expect(pdf).toContain('/F1 8.504 Tf');
  });

  it('ocultar a escala tira o texto do PDF', () => {
    const pdf = pdfText(projectWith({ viewLabel: { showScale: false } }));
    expect(pdf).toContain('(T\\351rreo) Tj');
    expect(pdf).not.toContain('(1:100) Tj');
  });
});
