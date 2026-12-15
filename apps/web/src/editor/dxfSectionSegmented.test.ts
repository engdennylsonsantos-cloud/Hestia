import { describe, expect, it } from 'vitest';
import { boxOf, multiPoints } from '@hestia/geom';
import { ProjectStore, createEmptyProject, makeWall } from '@hestia/model';
import { sectionDxf, sectionDxfGeometryOf } from './dxfExport.ts';

describe('DXF da vista de corte segmentada', () => {
  it('corta as paredes dos dois trechos e escreve o corte no arquivo', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addWall', wall: makeWall({ id: 'wA', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 2, y: -1 }, b: { x: 2, y: 3 }, height: 3 }) });
    store.exec({ type: 'addWall', wall: makeWall({ id: 'wB', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 2, y: 4 }, b: { x: 8, y: 4 }, height: 3 }) });
    store.exec({
      type: 'addView',
      view: { id: 'corte_seg', name: 'Corte S', kind: 'section', a: { x: 0, y: 0 }, b: { x: 4, y: 6 }, vertices: [{ x: 4, y: 0 }], depth: 3 },
    });
    const geo = sectionDxfGeometryOf(store.project, 'corte_seg');
    expect(geo.cut.length).toBeGreaterThan(0);
    const polys = geo.cut.flatMap((c) => c.polygons);
    const b = boxOf(multiPoints(polys));
    // Comprimento total 10: o corte ocupa desde perto de 2 até perto de 8 no eixo t.
    expect(b.minX).toBeLessThan(2.2);
    expect(b.minX).toBeGreaterThan(1.8);
    expect(b.maxX).toBeGreaterThan(7.8);
    expect(b.maxX).toBeLessThan(8.2);
    const dxf = sectionDxf(store.project, 'corte_seg');
    expect(dxf).toContain('CORTE_');
    expect(dxf.length).toBeGreaterThan(100);
  });
});
