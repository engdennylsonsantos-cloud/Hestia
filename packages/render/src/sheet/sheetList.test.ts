import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, emptyTitleBlock, type Sheet } from '@hestia/model';
import { buildSheetDrawList } from './build.ts';
import { sheetListPartsOf, sheetListSizeMm } from './sheetList.ts';

function projetoComPranchas(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('Lista'));
  const mk = (id: string, number: string, name: string, revision: string, viewports: Sheet['viewports'] = []): Sheet => ({
    id,
    number,
    name,
    size: 'A3',
    orientation: 'landscape',
    margin: 10,
    titleBlock: { ...emptyTitleBlock(), project: 'Lista', revision },
    viewports,
  });
  s.exec({ type: 'addSheet', sheet: mk('sh0', 'A-00', 'Capa', 'R0') });
  s.exec({ type: 'addSheet', sheet: mk('sh1', 'A-01', 'Planta térreo', 'R1') });
  s.exec({ type: 'addSheet', sheet: mk('sh2', 'A-02', 'Cortes', '0', [{ id: 'v1', view: { kind: 'sheetList' }, at: { x: 20, y: 20 }, size: { w: 180, h: 80 }, scale: 100 }]) });
  return s;
}

describe('lista de desenhos automática (D-8)', () => {
  it('gera número, título e revisão das pranchas do projeto na ordem', () => {
    const s = projetoComPranchas();
    const p = s.project;
    const parts = sheetListPartsOf(p, { id: 'v1', view: { kind: 'sheetList' }, at: { x: 20, y: 20 }, size: { w: 180, h: 80 }, scale: 100 }, 'pt');
    const textos = parts.texts.map((t) => t.text);
    expect(textos).toContain('Lista de desenhos');
    expect(textos).toContain('A-00');
    expect(textos).toContain('Capa');
    expect(textos).toContain('R0');
    expect(textos).toContain('A-01');
    expect(textos).toContain('Planta térreo');
    expect(textos).toContain('R1');
    expect(textos).toContain('A-02');
    expect(textos).toContain('Cortes');
  });

  it('a prancha desenha a lista e acompanha mudança de nome/revisão sem cache velho', () => {
    const s = projetoComPranchas();
    const before = buildSheetDrawList(s.project, 'sh2')!.groups[0]!.texts.map((t) => t.text);
    expect(before).toContain('Planta térreo');
    s.exec({ type: 'updateSheet', id: 'sh1', patch: { name: 'Planta baixa', titleBlock: { ...s.project.sheets![1]!.titleBlock, revision: 'R2' } } });
    const after = buildSheetDrawList(s.project, 'sh2')!.groups[0]!.texts.map((t) => t.text);
    expect(after).toContain('Planta baixa');
    expect(after).toContain('R2');
    expect(after).not.toContain('Planta térreo');
  });

  it('o tamanho cresce com o número de pranchas e o idioma traduz o título', () => {
    const s = projetoComPranchas();
    const h3 = sheetListSizeMm(s.project).h;
    expect(sheetListSizeMm(s.project).w).toBe(180);
    expect(h3).toBeCloseTo(10 + 6 + 3 * 4.6 + 6 + 2, 6);
    const p1 = { ...s.project, sheets: s.project.sheets!.slice(0, 1) };
    expect(sheetListSizeMm(p1).h).toBeLessThan(h3);
    const vp = { id: 'v1', view: { kind: 'sheetList' as const }, at: { x: 20, y: 20 }, size: { w: 180, h: 80 }, scale: 100 };
    expect(sheetListPartsOf(s.project, vp, 'en').texts.map((t) => t.text)).toContain('Drawing list');
  });
});
