import { describe, expect, it } from 'vitest';
import { DEFAULT_SHEET_VIEW_LABEL, LEGACY_SHEET_VIEW_LABEL, ProjectStore, createEmptyProject, emptyTitleBlock, migrateProject, resolveViewportLabel, sheetIssue, sheetOf, viewportIssue, viewportNumberText, type Sheet, type SheetViewport } from './index.ts';

const sheetOfTest = (over: Partial<Sheet> = {}): Sheet => ({
  id: 'sh1',
  number: 'A-101',
  name: 'Planta',
  size: 'A3',
  orientation: 'landscape',
  margin: 10,
  titleBlock: emptyTitleBlock(),
  viewports: [],
  ...over,
});

const vp = (over: Partial<SheetViewport> = {}): SheetViewport => ({
  id: 'v1',
  view: { kind: 'plan', levelId: 'lv_0' },
  at: { x: 20, y: 20 },
  size: { w: 150, h: 100 },
  scale: 100,
  ...over,
});

describe('rótulo de vista na prancha: modelo e compatibilidade', () => {
  it('projeto novo nasce com a escala abaixo do nome, menor e sem número', () => {
    const p = createEmptyProject();
    expect(p.sheetViewLabel).toEqual({
      scalePosition: 'below',
      nameSizeMm: 2.5,
      scaleSizeMm: 2,
      numberSizeMm: 2.5,
      showNumber: false,
      showScale: true,
      rule: true,
    });
    expect(DEFAULT_SHEET_VIEW_LABEL.scaleSizeMm).toBeLessThan(DEFAULT_SHEET_VIEW_LABEL.nameSizeMm!);
    expect(LEGACY_SHEET_VIEW_LABEL.scalePosition).toBe('beside');
  });

  it('arquivo antigo sem o campo não recebe o padrão novo: escala ao lado e no mesmo tamanho do nome', () => {
    const raw = JSON.parse(JSON.stringify(createEmptyProject())) as Record<string, unknown>;
    delete raw.sheetViewLabel;
    raw.schemaVersion = 36;
    const p = migrateProject(raw);
    expect(p.sheetViewLabel).toBeUndefined();
    const r = resolveViewportLabel({}, null, p, '1');
    expect(r).toMatchObject({ scalePosition: 'beside', nameSizeMm: 2.5, scaleSizeMm: 2.5, showScale: true, showNumber: false, rule: true });
  });

  it('vista → prancha → projeto: cada nível sobrescreve o anterior', () => {
    const p = createEmptyProject();
    expect(resolveViewportLabel({}, null, p, '1')).toMatchObject({ scalePosition: 'below', nameSizeMm: 2.5, scaleSizeMm: 2 });
    const s = sheetOfTest({ viewLabel: { scalePosition: 'beside', nameSizeMm: 3, scaleSizeMm: 1.5, numberSizeMm: 2, showNumber: true, showScale: true, rule: false } });
    expect(resolveViewportLabel({}, s, p, 'A')).toMatchObject({
      scalePosition: 'beside',
      nameSizeMm: 3,
      scaleSizeMm: 1.5,
      numberSizeMm: 2,
      showNumber: true,
      showScale: true,
      rule: false,
      number: 'A',
    });
    const v = vp({ number: 'V-07', label: { nameSizeMm: 4, scaleSizeMm: 2.2, showScale: false, rule: true } });
    expect(resolveViewportLabel(v, s, p, 'ignorado')).toMatchObject({
      scalePosition: 'beside',
      nameSizeMm: 4,
      scaleSizeMm: 2.2,
      numberSizeMm: 2,
      showScale: false,
      rule: true,
      number: 'V-07',
    });
  });

  it('o tamanho do nome define a escala em 80% quando a escala não tem tamanho próprio', () => {
    const p = createEmptyProject();
    const r = resolveViewportLabel(vp({ label: { sizeMm: 3.5 } }), null, p, '1');
    expect(r.nameSizeMm).toBe(3.5);
    expect(r.scaleSizeMm).toBeCloseTo(2.8, 9);
  });

  it('número da vista: próprio, do corte ou sequência na prancha', () => {
    const p = createEmptyProject();
    p.views = [{ id: 'sv1', name: 'Corte', kind: 'section', a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, depth: 2, number: 'C-03' }];
    expect(viewportNumberText(p, vp({ number: '9' }), 0)).toBe('9');
    expect(viewportNumberText(p, vp({ view: { kind: 'section', sectionId: 'sv1' } }), 0)).toBe('C-03');
    expect(viewportNumberText(p, vp(), 2)).toBe('3');
  });

  it('recusa tamanho inválido e posição desconhecida na prancha e na vista', () => {
    expect(sheetIssue(sheetOfTest({ viewLabel: { nameSizeMm: 0 } }))).toMatch(/legenda/);
    expect(sheetIssue(sheetOfTest({ viewLabel: { scalePosition: 'acima' as never } }))).toMatch(/posição/);
    expect(viewportIssue(sheetOfTest(), vp({ label: { scaleSizeMm: 0 } }))).toMatch(/legenda/);
    expect(viewportIssue(sheetOfTest(), vp({ label: { numberSizeMm: -1 } }))).toMatch(/legenda/);
    expect(viewportIssue(sheetOfTest(), vp({ label: { scalePosition: 'lado' as never } }))).toMatch(/posição/);
    expect(viewportIssue(sheetOfTest(), vp({ label: { scalePosition: 'below', nameSizeMm: 3, scaleSizeMm: 2 } }))).toBeNull();
  });

  it('grava a configuração na prancha e desfaz em um passo', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addSheet', sheet: sheetOfTest() });
    s.exec({
      type: 'updateSheet',
      id: 'sh1',
      patch: { viewLabel: { scalePosition: 'beside', nameSizeMm: 3, scaleSizeMm: 1.8, numberSizeMm: 2.2, showNumber: true, showScale: false, rule: false } },
    });
    const back = JSON.parse(JSON.stringify(s.project));
    expect(sheetOf(back, 'sh1')!.viewLabel).toEqual({
      scalePosition: 'beside',
      nameSizeMm: 3,
      scaleSizeMm: 1.8,
      numberSizeMm: 2.2,
      showNumber: true,
      showScale: false,
      rule: false,
    });
    s.undo();
    expect(sheetOf(s.project, 'sh1')!.viewLabel).toBeUndefined();
  });
});
