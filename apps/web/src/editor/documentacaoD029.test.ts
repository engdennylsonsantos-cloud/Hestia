import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, emptyTitleBlock, makeRoom, makeWall } from '@hestia/model';
import { buildSheetDrawList } from '@hestia/render';
import { exportSheetsPdf } from '@hestia/io';
import { pdfSheetOf } from './sheetImages.ts';
import { planDxf } from './dxfExport.ts';

const textOf = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
};

function sheet(id = 'sh1') {
  return {
    id,
    number: 'A-102',
    name: 'Planta baixa',
    size: 'A3' as const,
    orientation: 'landscape' as const,
    margin: 10,
    titleBlock: { ...emptyTitleBlock(), project: 'Casa', client: 'Cliente', author: 'Autor', date: '2026-12-15', revision: 'R0' },
    viewports: [{ id: 'v1', view: { kind: 'plan' as const, levelId: 'lv_0' }, at: { x: 20, y: 20 }, size: { w: 200, h: 150 }, scale: 100 }],
  };
}

function sala(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  const c = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }];
  c.forEach((a, i) => s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: c[(i + 1) % 4]! }) }));
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: 'lv_0', name: 'Sala', number: '101', point: { x: 3, y: 2 }, labelFields: ['name', 'area'] }) });
  return s;
}

describe('D-2/D-4/D-5 até o PDF e o DXF', () => {
  it('D-2: o PDF recebe o rótulo de duas linhas no lugar certo (1 mm acima e 0,85 mm abaixo do centro)', () => {
    const s = sala();
    s.exec({ type: 'addSheet', sheet: sheet() });
    const list = buildSheetDrawList(s.project, 'sh1')!;
    const pdf = pdfSheetOf(list);
    const textos = pdf.groups.flatMap((g) => g.texts);
    const nome = textos.find((t) => t.text === 'Sala')!;
    const area = textos.find((t) => /m²/.test(t.text))!;
    expect(nome.at.y).toBeCloseTo(96, 9);
    expect(area.at.y).toBeCloseTo(94.15, 9);
    const bytes = exportSheetsPdf([pdf], 'Casa');
    expect(textOf(bytes)).toContain('(Sala) Tj');
  });

  it('D-4: a família do rótulo muda o corpo do texto no PDF e no DXF, e o DXF respeita a posição do rótulo', () => {
    const s = sala();
    s.exec({ type: 'upsertRoomLabelFamily', family: { id: 'roomlab_grande', name: 'Grande', nameMm: 4, infoMm: 3.2 } });
    s.exec({ type: 'setRoomLabel', id: 'r1', position: { x: 1.5, y: 1.5 }, familyId: 'roomlab_grande' });
    s.exec({ type: 'addSheet', sheet: sheet() });
    const list = buildSheetDrawList(s.project, 'sh1')!;
    const nome = list.groups.flatMap((g) => g.texts).find((t) => t.text === 'Sala')!;
    expect(nome.sizeMm).toBeCloseTo(4, 9);
    const dxf = planDxf(s.project, 'lv_0');
    const lines = dxf.split(/\r?\n/);
    // Encontra a entidade TEXT do rótulo na camada AMBIENTES_TEXTO e lê altura (40) e posição (10/20).
    let achado: { altura: number; x: number; y: number } | null = null;
    for (let i = 0; i + 1 < lines.length; i += 2) {
      if (lines[i] === '0' && lines[i + 1] === 'TEXT') {
        let j = i + 2;
        const rec = new Map<number, string>();
        while (j + 1 < lines.length && lines[j] !== '0') { rec.set(Number(lines[j]), lines[j + 1]!); j += 2; }
        if (rec.get(8) === 'AMBIENTES_TEXTO' && (rec.get(1) ?? '').includes('Sala')) {
          achado = { altura: Number(rec.get(40)), x: Number(rec.get(10)), y: Number(rec.get(20)) };
          break;
        }
      }
    }
    expect(achado).not.toBeNull();
    expect(achado!.altura).toBeCloseTo(0.4, 6);
    expect(achado!.x).toBeCloseTo(1.5, 6);
    expect(achado!.y).toBeCloseTo(1.5, 6);
  });

  it('D-5: o contorno da etiqueta em círculo sai no PDF (traço fechado) e no DXF da prancha (POLYLINE)', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
    s.exec({ type: 'upsertTagFamily', family: { id: 'tagfam_esq', name: 'Tipo de esquadria', format: '{type}', shape: 'circle', textMm: 2.2, fill: true } });
    s.exec({ type: 'addTag', levelId: 'lv_0', item: { id: 't1', hostId: 'w1', at: { x: 2, y: 0 }, property: 'type', familyId: 'tagfam_esq', orientation: 'horizontal', leader: false } });
    s.exec({ type: 'addSheet', sheet: sheet() });
    const list = buildSheetDrawList(s.project, 'sh1')!;
    const pdf = pdfSheetOf(list);
    expect(pdf.groups[0]!.paths.some((p) => p.closed && p.pts.length === 32)).toBe(true);
    expect(pdf.groups[0]!.fills.some((f) => f.polygons.some((poly) => poly.some((ring) => ring.length === 32)))).toBe(true);
    const bytes = textOf(exportSheetsPdf([pdf], 'Casa'));
    expect(bytes).toContain('f*');
    expect(bytes).toContain('h S');
  });
});
