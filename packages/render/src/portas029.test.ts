import { describe, expect, it } from 'vitest';
import type { MultiPolygon, Vec2 } from '@hestia/geom';
import { computeSection, frameOfWall, openingGeometry } from '@hestia/engine';
import {
  ProjectStore,
  createEmptyProject,
  makeWall,
  type Opening,
  type OpeningType,
} from '@hestia/model';
import { openingPieces } from './model3d/openingParts.ts';
import { buildSectionDrawList, type SectionInput } from './section/build.ts';
import { LIGHT } from './plan/types.ts';

const v = (x: number, y: number): Vec2 => ({ x, y });
const base = (id: string): OpeningType => createEmptyProject().openingTypes[id]!;
const op = (typeId: string): Opening => ({
  id: 'p',
  kind: 'door',
  typeId,
  hostId: 'frente',
  offset: 3,
  flipHand: false,
  flipFacing: false,
  sillOverride: null,
  mark: '',
});

function facade(t: OpeningType): SectionInput {
  const store = new ProjectStore(createEmptyProject());
  store.exec({ type: 'upsertOpeningType', openingType: t });
  store.exec({ type: 'addWall', wall: makeWall({ id: 'frente', typeId: 'wt_alv14', levelId: 'lv_0', a: v(0, 0), b: v(6, 0), height: 3 }) });
  store.exec({ type: 'addOpening', opening: op(t.id) });
  const project = store.project;
  return {
    project,
    section: computeSection(project, { a: v(0, -2), b: v(6, -2), depth: 8 }),
    viewport: { cx: 3, cy: 1.5, zoom: 60, width: 800, height: 600 },
    theme: LIGHT,
    dark: false,
    showGrid: false,
  };
}

function pecas3d(input: SectionInput, open = false) {
  const p = input.project;
  const o = p.elements.p as Opening;
  const f = frameOfWall(p, 'frente')!;
  return openingPieces(p, o, openingGeometry(p, o, f), f, 2.8, open);
}

const largura = (polys: MultiPolygon): number => {
  const x = polys.flat(2).map((q) => q.x);
  return Math.max(...x) - Math.min(...x);
};
const altura = (polys: MultiPolygon): number => {
  const y = polys.flat(2).map((q) => q.y);
  return Math.max(...y) - Math.min(...y);
};

describe('boards e fullglass no 3D e na elevação', () => {
  it('boards: 3D e elevação têm as tábuas em relevo (leafPanel)', () => {
    const t: OpeningType = { ...base('ot_p90'), id: 'ot_b3d', leafStyle: 'boards' };
    const input = facade(t);
    const o = input.section.openings[0]!;
    const tabuas = o.model.parts.filter((x) => x.role === 'leafPanel');
    expect(tabuas.length).toBeGreaterThan(0);
    const pecas = pecas3d(input).filter((x) => x.role === 'leafPanel');
    expect(pecas).toHaveLength(tabuas.length);
    const d = buildSectionDrawList(input);
    for (const b of tabuas) {
      const w = b.box.t1 - b.box.t0;
      const h = b.box.z1 - b.box.z0;
      expect(d.fills.some((f) => Math.abs(largura(f.polygons) - w) < 1e-6 && Math.abs(altura(f.polygons) - h) < 1e-6)).toBe(true);
    }
  });

  it('fullglass: 3D e elevação têm o vidro inteiro e o quadro fino', () => {
    const t: OpeningType = { ...base('ot_p90'), id: 'ot_f3d', leafStyle: 'fullglass' };
    const input = facade(t);
    const o = input.section.openings[0]!;
    const vidro = o.model.parts.find((x) => x.role === 'glass')!;
    const pecas = pecas3d(input);
    expect(pecas.filter((x) => x.role === 'glass')).toHaveLength(1);
    expect(pecas.filter((x) => x.role === 'leaf')).toHaveLength(4);
    const d = buildSectionDrawList(input);
    const w = vidro.box.t1 - vidro.box.t0;
    const h = vidro.box.z1 - vidro.box.z0;
    expect(d.fills.some((f) => Math.abs(largura(f.polygons) - w) < 1e-6 && Math.abs(altura(f.polygons) - h) < 1e-6)).toBe(true);
  });
});

describe('porta de correr de 4 folhas no 3D', () => {
  it('as quatro folhas viram peças 3D e só as móveis se deslocam ao abrir', () => {
    const t: OpeningType = { ...base('ot_pc160'), id: 'ot_c4_3d', leaves: 4 };
    const input = facade(t);
    const fechadas = pecas3d(input);
    expect(fechadas.filter((x) => x.role === 'leaf')).toHaveLength(4);
    const abertas = pecas3d(input, true).filter((x) => x.role === 'leaf');
    expect(abertas.filter((x) => Math.abs(x.slide?.dx ?? 0) > 1e-9)).toHaveLength(2);
    expect(abertas.filter((x) => Math.abs(x.slide?.dx ?? 0) <= 1e-9)).toHaveLength(2);
  });
});
