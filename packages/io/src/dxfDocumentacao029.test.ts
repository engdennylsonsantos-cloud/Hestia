import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeWall } from '@hestia/model';
import { DXF_LAYER_ETIQUETAS, notesDxfOf, tagBadgePolyline } from './dxfNotes.ts';
import { exportDxf, type DxfLevelGeometry } from './dxf.ts';
import { sectionNotesDxfOf } from './dxfSectionNotes.ts';

const GEO: DxfLevelGeometry = { clusters: [], openings: [] };

describe('D-5: forma da etiqueta de família no DXF (D-2/D-4 no rótulo de ambiente vão no teste da prancha)', () => {
  it('tagBadgePolyline desenha círculo de 32 pontos, hexágono de 6 e retângulo de 4, em metros, na orientação vertical', () => {
    const p = createEmptyProject();
    p.settings.tagFamilies = [
      { id: 'c', name: 'C', format: '{type}', shape: 'circle', textMm: 2.2, fill: true },
      { id: 'h', name: 'H', format: '{type}', shape: 'hexagon', textMm: 2 },
      { id: 'r', name: 'R', format: '{type}', shape: 'rect', textMm: 2 },
    ];
    const base = { at: { x: 2, y: 1 }, property: 'type' as const };
    expect(tagBadgePolyline(p, { ...base, familyId: 'c', orientation: 'horizontal' }, 'P1', 0.1)!.pts).toHaveLength(32);
    expect(tagBadgePolyline(p, { ...base, familyId: 'h', orientation: 'horizontal' }, 'P1', 0.1)!.pts).toHaveLength(6);
    expect(tagBadgePolyline(p, { ...base, familyId: 'r', orientation: 'horizontal' }, 'P1', 0.1)!.pts).toHaveLength(4);
    const vertical = tagBadgePolyline(p, { ...base, familyId: 'r', orientation: 'vertical' }, 'P1', 0.1)!;
    expect(vertical.closed).toBe(true);
    expect(vertical.layer).toBe(DXF_LAYER_ETIQUETAS);
    expect(vertical.pts.some((q) => Math.abs(q.x - 2) > 1e-6)).toBe(true);
    expect(tagBadgePolyline(p, { ...base, property: 'type', familyId: undefined }, 'P1', 0.1)).toBeNull();
  });

  it('notesDxfOf usa a altura da família (2,2 mm = 0,22 m em 1:100) e grava a polilinha fechada na camada ETIQUETAS', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
    s.exec({ type: 'upsertTagFamily', family: { id: 'tagfam_esq', name: 'Tipo de esquadria', format: '{type}', shape: 'circle', textMm: 2.2, fill: true } });
    s.exec({ type: 'addTag', levelId: 'lv_0', item: { id: 't1', hostId: 'w1', at: { x: 2, y: 0 }, property: 'type', familyId: 'tagfam_esq', orientation: 'horizontal', leader: false } });
    const notes = notesDxfOf(s.project, 'lv_0', 100);
    const texto = notes.texts.find((t) => t.layer === DXF_LAYER_ETIQUETAS)!;
    expect(texto.height).toBeCloseTo(0.22, 9);
    expect(notes.polylines).toHaveLength(1);
    expect(notes.polylines![0]!.closed).toBe(true);
    expect(notes.polylines![0]!.layer).toBe(DXF_LAYER_ETIQUETAS);
    expect(notes.polylines![0]!.pts).toHaveLength(32);
    const dxf = exportDxf(s.project, 'lv_0', { ...GEO, notes });
    expect(dxf).toMatch(new RegExp(`\\r?\\n8\\r?\\n${DXF_LAYER_ETIQUETAS}\\r?\\n`));
    // A polilinha da etiqueta saiu como POLYLINE (a primeira entidade POLYLINE da camada ETIQUETAS).
    expect(dxf).toMatch(/POLYLINE/);
  });

  it('sectionNotesDxfOf também aplica a família e o contorno da etiqueta na vista de corte', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addView', view: { id: 'sv1', name: 'Corte', kind: 'section', a: { x: 0, y: -1 }, b: { x: 4, y: -1 }, depth: 4 } });
    s.exec({ type: 'upsertTagFamily', family: { id: 'tagfam_esq', name: 'Tipo de esquadria', format: '{type}', shape: 'circle', textMm: 2.2 } });
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
    s.exec({ type: 'addTag', levelId: 'lv_0', sectionId: 'sv1', item: { id: 't1', hostId: 'w1', at: { x: 2, y: 1 }, property: 'type', familyId: 'tagfam_esq', orientation: 'horizontal', leader: false } });
    const notes = sectionNotesDxfOf(s.project, 'sv1', 100)!;
    expect(notes.polylines).toHaveLength(1);
    expect(notes.polylines![0]!.pts).toHaveLength(32);
    expect(notes.texts.find((t) => t.layer === DXF_LAYER_ETIQUETAS)!.height).toBeCloseTo(0.22, 9);
  });
});
