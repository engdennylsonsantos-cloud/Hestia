import { describe, expect, it } from 'vitest';
import { BIBLIOTECA_MEP, ProjectStore, createEmptyProject, makeWall, sheetInnerBox, sheetOf, type Component } from '@hestia/model';
import { gruposDeVistas } from './sheetInsertSources.ts';
import { addSheetAction, addViewAction } from './sheetActions.ts';
import { addViewsAction, contentSizeMm, centredSpotFor } from './sheetInsert.ts';

/*
 * Planta na prancha (G4 da vistoria de 11/12): a vista entra na escala/tamanho do conteúdo e centrada na área útil, não
 * pequena no canto. A legenda e as tabelas MEP também calculam o tamanho da caixa. Valores literais.
 */

const PLAN = { kind: 'plan', levelId: 'lv_0' } as const;

function casa(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, height: 3 }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 0, y: 8 }, height: 3 }) });
  return s;
}

describe('inserir a planta na prancha', () => {
  it('uma vista sozinha na prancha vazia entra centrada na área útil', () => {
    const s = casa();
    const id = addSheetAction(s);
    const [vpId] = addViewsAction(s, id, [{ view: PLAN, scale: 100 }]);
    const sheet = sheetOf(s.project, id)!;
    const vp = sheet.viewports.find((v) => v.id === vpId)!;
    const inner = sheetInnerBox(sheet);
    expect(vp.at.x + vp.size.w / 2).toBeCloseTo(inner.x0 + (inner.x1 - inner.x0) / 2, 6);
    expect(vp.at.y + vp.size.h / 2).toBeCloseTo(inner.y0 + (inner.y1 - inner.y0) / 2, 6);
  });

  it('o caminho "criar prancha da planta atual" também centra', () => {
    const s = casa();
    const id = addSheetAction(s);
    const vpId = addViewAction(s, id, PLAN, 100, true);
    const sheet = sheetOf(s.project, id)!;
    const vp = sheet.viewports.find((v) => v.id === vpId)!;
    expect(vp.at).toEqual(centredSpotFor(sheet, vp.size));
  });

  it('a caixa da planta é o tamanho do conteúdo na escala (não um tamanho fixo de 180 × 130)', () => {
    const s = casa();
    // 10 × 8 m a 1:100: 100 × 80 mm de desenho + 30 mm de folga em cada eixo.
    expect(contentSizeMm(s.project, PLAN, 100)).toEqual({ w: 130, h: 110 });
  });

  it('legenda e tabelas MEP têm tamanho de conteúdo próprio', () => {
    const s = casa();
    // Sem MEP no projeto a legenda ainda tem uma linha (o aviso "Sem itens").
    const legenda = contentSizeMm(s.project, { kind: 'mepLegend' }, 100);
    expect(legenda.w).toBe(130);
    expect(legenda.h).toBeGreaterThan(20);
    expect(contentSizeMm(s.project, { kind: 'mepTable', table: 'hidraulico' }, 100).w).toBe(200);
  });
});

describe('legendas e tabelas MEP na janela Inserir vistas', () => {
  it('a legenda da vista com MEP e as tabelas aparecem como fontes de prancha', () => {
    const s = casa();
    const p = structuredClone(s.project);
    const f = BIBLIOTECA_MEP.find((x) => x.id === 'fam_tomada_2p_t')!;
    p.componentFamilies = { [f.id]: structuredClone(f) };
    p.elements['t1'] = { id: 't1', kind: 'component', familyId: f.id, typeId: null, levelId: 'lv_0', order: 1, x: 1, y: 1, z: 0, rotation: 0, mirrored: false, mark: 't1' } as Component;
    const grupos = gruposDeVistas(p, 'pt');
    expect(grupos.map((g) => g.titulo)).toContain('Legendas');
    expect(grupos.map((g) => g.titulo)).toContain('Tabelas MEP');
    const fontes = grupos.flatMap((g) => g.fontes);
    expect(fontes.some((x) => x.view.kind === 'mepLegend' && x.view.levelId === 'lv_0')).toBe(true);
    expect(fontes.some((x) => x.view.kind === 'mepTable' && x.view.table === 'eletrico')).toBe(true);
    expect(fontes.some((x) => x.view.kind === 'mepTable' && x.view.table === 'hidraulico')).toBe(true);
  });
});
