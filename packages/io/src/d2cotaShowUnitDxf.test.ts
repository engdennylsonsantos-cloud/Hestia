import { describe, expect, it } from 'vitest';
import { DEFAULT_DIMENSION_STYLE, ProjectStore, createEmptyProject, makeWall, type Project } from '@hestia/model';
import { exportDxf, type DxfLevelGeometry } from './dxf.ts';
import { DXF_LAYER_COTAS, notesDxfOf } from './dxfNotes.ts';
import { sectionNotesDxfOf } from './dxfSectionNotes.ts';

const GEO: DxfLevelGeometry = { clusters: [], openings: [] };

function projeto(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addDimension', levelId: 'lv_0', dimension: { id: 'd1', a: { x: 0, y: 0 }, b: { x: 3.25, y: 0 }, offset: 1 } });
  return s;
}

const textosDaCota = (s: ProjectStore): string[] =>
  notesDxfOf(s.project, 'lv_0', 100).texts.filter((t) => t.layer === DXF_LAYER_COTAS).map((t) => t.text);

function corte(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, height: 3 }) });
  s.exec({ type: 'addView', view: { id: 'sv1', name: 'Corte AA', kind: 'section', a: { x: 0, y: -2 }, b: { x: 6, y: -2 }, depth: 8 } });
  s.exec({ type: 'addDimension', levelId: 'lv_0', sectionId: 'sv1', dimension: { id: 'd1', a: { x: 0, y: 0 }, b: { x: 3.25, y: 0 }, offset: 0.4 } });
  return s;
}

describe('DXF das cotas com e sem unidade', () => {
  it('estilo global: mostra a unidade por padrão e omite quando desligado', () => {
    const s = projeto();
    expect(textosDaCota(s)).toEqual(['3,25 m']);
    s.exec({ type: 'setDimensionStyle', patch: { showUnit: false } });
    expect(textosDaCota(s)).toEqual(['3,25']);
    const dxf = exportDxf(s.project, 'lv_0', { ...GEO, notes: notesDxfOf(s.project, 'lv_0', 100) });
    expect(dxf).toContain('\r\n1\r\n3,25\r\n');
    expect(dxf).not.toContain('\r\n1\r\n3,25 m\r\n');
  });

  it('família nomeada sem unidade vale no DXF da planta', () => {
    const s = projeto();
    s.exec({ type: 'upsertDimensionFamily', family: { ...DEFAULT_DIMENSION_STYLE, id: 'fam_sem', name: 'Sem unidade', showUnit: false } });
    s.exec({ type: 'updateDimension', levelId: 'lv_0', id: 'd1', patch: { familyId: 'fam_sem' } });
    expect(textosDaCota(s)).toEqual(['3,25']);
  });

  it('família nomeada sem unidade vale no DXF do corte/elevação', () => {
    const s = corte();
    expect(sectionNotesDxfOf(s.project, 'sv1', 100)!.texts.filter((t) => t.layer === DXF_LAYER_COTAS).map((t) => t.text)).toEqual(['3,25 m']);
    s.exec({ type: 'upsertDimensionFamily', family: { ...DEFAULT_DIMENSION_STYLE, id: 'fam_sem', name: 'Sem unidade', showUnit: false } });
    s.exec({ type: 'updateDimension', levelId: 'lv_0', sectionId: 'sv1', id: 'd1', patch: { familyId: 'fam_sem' } });
    expect(sectionNotesDxfOf(s.project, 'sv1', 100)!.texts.filter((t) => t.layer === DXF_LAYER_COTAS).map((t) => t.text)).toEqual(['3,25']);
  });

  it('projeto existente sem o campo continua com unidade no DXF', () => {
    const s = projeto();
    const legado: Project = { ...s.project, settings: { ...s.project.settings, dimensionStyle: { ...DEFAULT_DIMENSION_STYLE, showUnit: undefined } } };
    expect(notesDxfOf(legado, 'lv_0', 100).texts.filter((t) => t.layer === DXF_LAYER_COTAS).map((t) => t.text)).toEqual(['3,25 m']);
  });
});
