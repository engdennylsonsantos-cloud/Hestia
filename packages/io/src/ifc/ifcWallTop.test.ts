import { describe, expect, it } from 'vitest';
import { createEmptyProject, makeWall, ProjectStore, type Project } from '@hestia/model';
import { exportIfc } from './ifcExport.ts';
import type { IfcGeometry } from './ifcTypes.ts';

const TS = '2026-01-01T00:00:00';
const count = (text: string, type: string): number => (text.match(new RegExp(`=${type}\\(`, 'g')) ?? []).length;

/** Oitão de 6 m: topo em V, 3,205 m nas pontas e 4,105 m na cumeeira (x = 3). */
function gable(topProfile?: Array<{ t: number; h: number }>, height = 4.105): { p: Project; geo: IfcGeometry } {
  const s = new ProjectStore(createEmptyProject());
  s.exec({
    type: 'addWall',
    wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, height: 3, attachTopToRoof: true }),
  });
  const th = 0.15;
  const footprints = [[[{ x: 0, y: th / 2 }, { x: 6, y: th / 2 }, { x: 6, y: -th / 2 }, { x: 0, y: -th / 2 }]]];
  return {
    p: s.project,
    geo: { walls: [{ wallId: 'w1', footprints, baseZ: 0, height, topProfile }], openings: [], floors: [], slabs: [], roofs: [], stairs: [] },
  };
}

describe('topo de parede anexada ao telhado (oitão)', () => {
  const profile = [{ t: 0, h: 3.205 }, { t: 3, h: 4.105 }, { t: 6, h: 3.205 }];

  it('com perfil em V recorta por dois semiespaços delimitados (um por água)', () => {
    const { p, geo } = gable(profile);
    const text = exportIfc(p, geo, { timestamp: TS });
    expect(count(text, 'IFCPOLYGONALBOUNDEDHALFSPACE')).toBe(2);
    expect(count(text, 'IFCBOOLEANCLIPPINGRESULT')).toBe(2);
    expect(text).toMatch(/IFCSHAPEREPRESENTATION\(#\d+,'Body','Clipping'/);
    expect(text).toContain('IFCPLANE(');
  });

  it('com topo plano continua prisma simples, sem recorte', () => {
    const { p, geo } = gable([{ t: 0, h: 3 }, { t: 6, h: 3 }], 3);
    const text = exportIfc(p, geo, { timestamp: TS });
    expect(count(text, 'IFCPOLYGONALBOUNDEDHALFSPACE')).toBe(0);
  });

  it('sem perfil não recorta', () => {
    const { p, geo } = gable();
    expect(count(exportIfc(p, geo, { timestamp: TS }), 'IFCBOOLEANCLIPPINGRESULT')).toBe(0);
  });
});
