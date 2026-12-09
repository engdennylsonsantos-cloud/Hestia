import { describe, expect, it } from 'vitest';
import { createEmptyProject, ladosPadrao, makeLot, type Project } from '@hestia/model';
import { exportIfc } from './ifcExport.ts';
import type { IfcGeometry } from './ifcTypes.ts';

const GEO: IfcGeometry = { walls: [], openings: [], floors: [], slabs: [], roofs: [], stairs: [] };

const comLote = (): Project => {
  const p = structuredClone(createEmptyProject());
  const nivel = Object.keys(p.levels)[0]!;
  p.elements.lt1 = { ...makeLot({ id: 'lt1', levelId: nivel, contorno: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 20 }, { x: 0, y: 20 }], lados: ladosPadrao(4) }), order: 0 };
  return p;
};

describe('lote no IFC', () => {
  it('sai como IfcAnnotation com polilinha fechada contida no IfcSite, sem representação no sítio', () => {
    const txt = exportIfc(comLote(), GEO, { timestamp: '2026-01-01T00:00:00' });
    expect(txt.match(/IFCANNOTATION\(/g)).toHaveLength(1);
    const poli = /IFCPOLYLINE\(\(([^)]*)\)\)/.exec(txt)![1]!.split(',');
    expect(poli).toHaveLength(5);
    expect(poli[0]).toBe(poli[4]);
    expect(/IFCSITE\([^;]*\);/.exec(txt)![0]).not.toMatch(/IFCPRODUCTDEFINITIONSHAPE/);
  });
  it('sem lote nada é escrito', () => {
    const txt = exportIfc(createEmptyProject(), GEO, { timestamp: '2026-01-01T00:00:00' });
    expect(txt).not.toContain('IFCANNOTATION');
  });
});
