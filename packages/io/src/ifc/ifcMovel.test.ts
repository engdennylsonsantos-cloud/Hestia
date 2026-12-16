import { describe, expect, it } from 'vitest';
import { buildFurnitureAsset, createEmptyProject, type Project } from '@hestia/model';
import { exportIfc } from './ifcExport.ts';
import type { IfcGeometry } from './ifcTypes.ts';

const GEO: IfcGeometry = { walls: [], openings: [], floors: [], slabs: [], roofs: [], stairs: [] };
const TRI = [0, 1, 2];

const comMovel = (espelhado: boolean): Project => {
  const p = structuredClone(createEmptyProject());
  const nivel = p.levels[0]!.id;
  const asset = buildFurnitureAsset({
    name: 'Tri', sourceFileName: 'tri.glb', sourceFormat: 'glb',
    defs: [{ id: 'd', name: 'd', positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normals: new Float32Array(9), uvs: new Float32Array(0), indices: new Uint32Array(TRI), groups: [{ start: 0, count: 3, materialIndex: 0 }] }],
    materials: [{ name: 'm', color: [1, 1, 1], opacity: 1 }], textures: [], recenter: false,
  }, 'a1');
  p.furniture = { assets: { a1: asset } };
  p.elements.m1 = { id: 'm1', kind: 'furniture', assetId: 'a1', levelId: nivel, x: 10, y: 20, z: 0, rotation: 0, scale: 2, mirrored: espelhado, name: 'Móvel', order: 0 };
  return p;
};
const exporta = (p: Project): string => exportIfc(p, GEO, { timestamp: '2026-01-01T00:00:00' });

describe('móvel importado no IFC', () => {
  it('sai como IfcFurniture com malha no mundo (escala e posição), sem sair como proxy', () => {
    const txt = exporta(comMovel(false));
    expect(txt.match(/IFCFURNITURE\(/g)).toHaveLength(1);
    expect(txt).toContain('IFCTRIANGULATEDFACESET');
    expect(txt).toMatch(/\(10\.000000,20\.000000,0\.000000\)/);
    expect(txt).toMatch(/\(12\.000000,20\.000000,0\.000000\)/);
    expect(txt).toMatch(/\(10\.000000,22\.000000,0\.000000\)/);
  });
  it('espelhado inverte a ordem dos vértices (normais corretas)', () => {
    const ordem = (t: string): string => /IFCTRIANGULATEDFACESET\(#\d+,\$,\$,\(([^)]*)\)/.exec(t)![1]!;
    expect(ordem(exporta(comMovel(false)))).toBe('(1,2,3');
    expect(ordem(exporta(comMovel(true)))).toBe('(1,3,2');
  });
  it('asset ausente: não sai e avisa', () => {
    const p = comMovel(false);
    p.furniture = { assets: {} };
    const avisos: string[] = [];
    exportIfc(p, GEO, { timestamp: '2026-01-01T00:00:00', avisos });
    expect(avisos.length).toBeGreaterThan(0);
  });
});
