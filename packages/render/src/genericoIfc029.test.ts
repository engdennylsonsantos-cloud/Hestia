import { describe, expect, it } from 'vitest';
import { computeSection, resolveLevel } from '@hestia/engine';
import { ProjectStore, createEmptyProject, EMPTY_SECTION_ANNOTATIONS, type Project, type SectionView, type SheetViewport } from '@hestia/model';
import { buildPlanDrawList, type PlanInput } from './plan/build.ts';
import { LIGHT } from './plan/types.ts';
import { buildSectionDrawList } from './section/build.ts';
import { planPartsOf, sectionPartsOf } from './sheet/viewports.ts';

const P = (x: number, y: number) => ({ x, y });
const LV = 'lv_0';
const CORTE: SectionView = { id: 'sec_corte', name: 'Corte', kind: 'section', a: P(2.05, -2), b: P(2.05, 4), depth: 6 };
const ELEV: SectionView = { id: 'sec_elev', name: 'Elevação', kind: 'elevation', a: P(-1, -2), b: P(7, -2), depth: 8 };

/** Genérico importado SEM contorno: tetraedro fechado que o corte x = 2,05 atravessa e que está atrás da elevação. */
function projeto(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addView', view: CORTE });
  s.exec({ type: 'addView', view: ELEV });
  s.exec({
    type: 'addGeneric',
    generic: {
      id: 'gn',
      kind: 'generic',
      levelId: LV,
      name: 'Tubo IFC',
      sourceClass: 'IFCPIPESEGMENT',
      mesh: {
        positions: new Float32Array([1.5, 0.5, 0, 2.5, 0.5, 0, 2, 1.5, 0, 2, 1, 2]),
        indices: new Uint32Array([0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3]),
      },
    } as never,
  });
  return s.project;
}

function entradaPlanta(p: Project): PlanInput {
  return {
    project: p,
    levelId: LV,
    resolved: resolveLevel(p, LV),
    below: null,
    viewport: { cx: 2, cy: 1.5, zoom: 60, width: 800, height: 600 },
    theme: LIGHT,
    dark: false,
    selection: [],
    hover: null,
    preview: [],
    inference: null,
    showGrid: false,
  };
}

const VIEWPORT_PRANCHA = { id: 'vp', view: { kind: 'plan', levelId: LV }, at: P(10, 10), size: { w: 200, h: 150 }, scale: 50 } as unknown as SheetViewport;

describe('objeto genérico importado (IFC) sem contorno nas vistas 2D', () => {
  it('planta: sem outline, desenha o casco convexo da malha em traço fechado', () => {
    const d = buildPlanDrawList(entradaPlanta(projeto()));
    const contornos = d.strokes.filter((s) => s.closed && s.pts.length === 3);
    expect(contornos).toHaveLength(1);
    const pts = contornos[0]!.pts.map((q) => [q.x, q.y]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
    expect(pts).toEqual([
      [1.5, 0.5],
      [2, 1.5],
      [2.5, 0.5],
    ]);
  });

  it('corte: a malha atravessada pelo plano gera região cortada e desenho', () => {
    const p = projeto();
    const sec = computeSection(p, { a: CORTE.a, b: CORTE.b, depth: CORTE.depth });
    expect(sec.cut.some((r) => r.sources.some((o) => o.genericId === 'gn'))).toBe(true);
    const draw = buildSectionDrawList({
      project: p,
      section: sec,
      viewport: { cx: 2, cy: 1.5, zoom: 60, width: 800, height: 600 },
      theme: LIGHT,
      dark: false,
      showGrid: false,
      annotations: EMPTY_SECTION_ANNOTATIONS,
    });
    expect(draw.fills.length).toBeGreaterThanOrEqual(1);
    expect(draw.strokes.length).toBeGreaterThanOrEqual(1);
  });

  it('elevação: a malha atrás do plano entra em beyond e é desenhada', () => {
    const p = projeto();
    const sec = computeSection(p, { a: ELEV.a, b: ELEV.b, depth: ELEV.depth });
    expect(sec.beyond.some((b) => b.genericId === 'gn')).toBe(true);
    const draw = buildSectionDrawList({
      project: p,
      section: sec,
      viewport: { cx: 2, cy: 1.5, zoom: 60, width: 800, height: 600 },
      theme: LIGHT,
      dark: false,
      showGrid: false,
      annotations: EMPTY_SECTION_ANNOTATIONS,
    });
    expect(draw.strokes.length).toBeGreaterThanOrEqual(1);
  });

  it('prancha: aparece na vista de planta (contorno fechado) e na de corte', () => {
    const p = projeto();
    const planta = planPartsOf(p, LV, VIEWPORT_PRANCHA);
    expect(planta.paths.some((q) => q.closed && q.pts.length === 3)).toBe(true);
    expect(sectionPartsOf(p, CORTE.id, VIEWPORT_PRANCHA).fills.length).toBeGreaterThanOrEqual(1);
  });
});
