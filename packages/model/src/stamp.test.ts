import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { applySheetCommand } from './sheetCommands.ts';
import { emptyTitleBlock, sheetDimsMm, sheetIssue, type Sheet } from './sheet.ts';
import {
  BUILTIN_STAMPS,
  CLASSIC_STAMP,
  STAMP_CLASSIC_ID,
  STAMP_SIDE_ID,
  STAMP_STRIP_ID,
  cloneStampTemplate,
  exportStampTemplate,
  parseStampTemplateFile,
  resolveStampTemplate,
  sheetTemplateIssue,
  stampBoxOf,
  stampFieldValue,
  stampPlacement,
  stampTemplateIssue,
  type StampTemplate,
} from './stamp.ts';

const sheet = (over: Partial<Sheet> = {}): Sheet => ({
  id: 'sh1', number: 'A-101', name: 'Planta', size: 'A3', orientation: 'landscape', margin: 10,
  titleBlock: { ...emptyTitleBlock(), project: 'Casa' }, viewports: [], ...over,
});

describe('modelos de carimbo embutidos', () => {
  it('todos são válidos e têm ids únicos', () => {
    for (const t of BUILTIN_STAMPS) expect(stampTemplateIssue(t), t.id).toBeNull();
    expect(new Set(BUILTIN_STAMPS.map((t) => t.id)).size).toBe(BUILTIN_STAMPS.length);
    expect(BUILTIN_STAMPS.length).toBeGreaterThanOrEqual(4);
  });

  it('prancha antiga (sem stamp) usa o clássico: 120 x 44 mm no canto inferior direito', () => {
    const p = createEmptyProject();
    const s = sheet();
    expect(resolveStampTemplate(p, s).id).toBe(STAMP_CLASSIC_ID);
    expect(stampBoxOf(p, s)).toEqual({ x: 420 - 10 - 120, y: 10, w: 120, h: 44 });
  });

  it('modelo que não existe mais volta ao clássico', () => {
    const p = createEmptyProject();
    expect(resolveStampTemplate(p, { stamp: { templateId: 'sumiu' } }).id).toBe(STAMP_CLASSIC_ID);
  });
});

describe('posição do carimbo', () => {
  it('a tabela de revisões cresce o bloco', () => {
    const s = sheet({ revisions: [{ tag: 'A', date: '', description: '' }, { tag: 'B', date: '', description: '' }] });
    expect(stampPlacement(CLASSIC_STAMP, s).box.h).toBe(44 + 16);
  });

  it('âncoras: cantos da área útil', () => {
    const s = sheet();
    const tl = stampPlacement(CLASSIC_STAMP, { ...s, stamp: { templateId: STAMP_CLASSIC_ID, anchor: 'top-left' } });
    expect(tl.main).toEqual({ x: 10, y: 297 - 10 - 44, w: 120, h: 44 });
  });

  it('faixa ocupa a largura útil e a lateral a altura útil, com escala nos elementos', () => {
    const s = sheet();
    const strip = BUILTIN_STAMPS.find((t) => t.id === STAMP_STRIP_ID)!;
    const pl = stampPlacement(strip, s);
    expect(pl.main.w).toBe(400);
    expect(pl.sx).toBeCloseTo(400 / strip.w);
    const side = BUILTIN_STAMPS.find((t) => t.id === STAMP_SIDE_ID)!;
    const ps = stampPlacement(side, s);
    expect(ps.main.h).toBe(277);
    expect(ps.sy).toBeCloseTo(277 / side.h);
  });

  it('papel personalizado muda a folha', () => {
    expect(sheetDimsMm({ size: 'A4', orientation: 'portrait', paperMm: { w: 500, h: 700 } })).toEqual({ w: 500, h: 700 });
    expect(sheetIssue(sheet({ paperMm: { w: 10, h: 700 } }))).not.toBeNull();
    expect(sheetIssue(sheet({ paperMm: { w: 500, h: 700 } }))).toBeNull();
  });
});

describe('campos', () => {
  it('valores vêm da prancha e do bloco de títulos', () => {
    const s = sheet({ discipline: 'Arquitetura', titleBlock: { ...emptyTitleBlock(), address: 'Rua 1', responsible: 'Fulano', status: 'Aprovado', free: 'x', scaleNote: '1:75' } });
    expect(stampFieldValue('sheetTitle', s, '1:50')).toBe('A-101  Planta  ·  Arquitetura');
    expect(stampFieldValue('address', s, '')).toBe('Rua 1');
    expect(stampFieldValue('responsible', s, '')).toBe('Fulano');
    expect(stampFieldValue('scale', s, '1:50')).toBe('1:75');
    expect(stampFieldValue('status', s, '')).toBe('Aprovado');
    expect(stampFieldValue('free', s, '')).toBe('x');
    expect(stampFieldValue('scale', sheet(), '1:50')).toBe('1:50');
  });
});

describe('validação e arquivo', () => {
  const base = (): StampTemplate => cloneStampTemplate(CLASSIC_STAMP, 'stp_1', 'Meu');

  it('recusa medidas e ids inválidos', () => {
    expect(stampTemplateIssue({ ...base(), w: NaN })).not.toBeNull();
    expect(stampTemplateIssue({ ...base(), name: ' ' })).not.toBeNull();
    const dup = base();
    dup.elements.push({ ...dup.elements[0]! });
    expect(stampTemplateIssue(dup)).not.toBeNull();
    const img = base();
    img.elements.push({ id: 'lg', kind: 'logo', x: 0, y: 0, w: 10, h: 10, src: 'http://x/y.png' });
    expect(stampTemplateIssue(img)).not.toBeNull();
  });

  it('exporta e importa sem perda, com id novo', () => {
    const t = base();
    const r = parseStampTemplateFile(exportStampTemplate(t), 'stp_novo');
    expect('template' in r && r.template).toEqual({ ...t, id: 'stp_novo' });
    expect('error' in parseStampTemplateFile('{"format":"x"}', 'a')).toBe(true);
    expect('error' in parseStampTemplateFile('nao-json', 'a')).toBe(true);
  });

  it('modelo de prancha exige carimbo existente e papel válido', () => {
    const t = { id: 'stt_1', name: 'A', size: 'A3' as const, orientation: 'landscape' as const, margin: 10, stampId: STAMP_CLASSIC_ID };
    expect(sheetTemplateIssue(t, true)).toBeNull();
    expect(sheetTemplateIssue(t, false)).not.toBeNull();
    expect(sheetTemplateIssue({ ...t, paperMm: { w: 1, h: 1 } }, true)).not.toBeNull();
  });
});

describe('comandos', () => {
  it('grava, substitui e remove modelo do projeto; embutido é recusado', () => {
    const p = createEmptyProject();
    const t = cloneStampTemplate(CLASSIC_STAMP, 'stp_1', 'Meu');
    applySheetCommand(p, { type: 'upsertStampTemplate', template: t });
    applySheetCommand(p, { type: 'upsertStampTemplate', template: { ...t, name: 'Outro' } });
    expect(p.stampTemplates).toHaveLength(1);
    expect(p.stampTemplates![0]!.name).toBe('Outro');
    expect(() => applySheetCommand(p, { type: 'upsertStampTemplate', template: { ...t, id: 'builtin:x' } })).toThrow();
    applySheetCommand(p, { type: 'removeStampTemplate', id: 'stp_1' });
    expect(p.stampTemplates).toEqual([]);
  });

  it('não remove carimbo em uso por prancha ou por modelo de prancha', () => {
    const p = createEmptyProject();
    applySheetCommand(p, { type: 'upsertStampTemplate', template: cloneStampTemplate(CLASSIC_STAMP, 'stp_1', 'Meu') });
    applySheetCommand(p, { type: 'addSheet', sheet: sheet({ stamp: { templateId: 'stp_1' } }) });
    expect(() => applySheetCommand(p, { type: 'removeStampTemplate', id: 'stp_1' })).toThrow();
    applySheetCommand(p, { type: 'upsertSheetTemplate', template: { id: 'stt_1', name: 'M', size: 'A4', orientation: 'portrait', margin: 8, stampId: 'stp_1' } });
    expect(() => applySheetCommand(p, { type: 'upsertSheetTemplate', template: { id: 'stt_2', name: 'M', size: 'A4', orientation: 'portrait', margin: 8, stampId: 'nao' } })).toThrow();
    applySheetCommand(p, { type: 'removeSheetTemplate', id: 'stt_1' });
    expect(p.sheetTemplates).toEqual([]);
  });

  it('texto e imagem livres são vistas válidas; imagem inválida é recusada', () => {
    const p = createEmptyProject();
    applySheetCommand(p, { type: 'addSheet', sheet: sheet() });
    const vp = { id: 'v1', at: { x: 20, y: 20 }, size: { w: 50, h: 20 }, scale: 1 };
    applySheetCommand(p, { type: 'addViewport', sheetId: 'sh1', viewport: { ...vp, view: { kind: 'freeText', text: 'Oi', sizeMm: 3 } } });
    expect(() => applySheetCommand(p, { type: 'addViewport', sheetId: 'sh1', viewport: { ...vp, id: 'v2', view: { kind: 'freeImage', src: 'x' } } })).toThrow();
    expect(() => applySheetCommand(p, { type: 'addViewport', sheetId: 'sh1', viewport: { ...vp, id: 'v3', view: { kind: 'freeText', text: 'a', sizeMm: 0 } } })).toThrow();
    applySheetCommand(p, { type: 'updateSheet', id: 'sh1', patch: { guides: [{ id: 'g1', axis: 'x', at: 50 }] } });
    expect(p.sheets![0]!.guides).toHaveLength(1);
    expect(() => applySheetCommand(p, { type: 'updateSheet', id: 'sh1', patch: { guides: [{ id: 'g1', axis: 'x', at: NaN }] } })).toThrow();
  });
});
