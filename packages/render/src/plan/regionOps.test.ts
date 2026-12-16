import { describe, expect, it } from 'vitest';
import type { Polygon } from '@hestia/geom';
import { FILLED_REGION_TYPES_DEFAULT, createEmptyProject, type DetailRegion, type FilledRegionType, type Project } from '@hestia/model';
import { hatchSegments } from './hatch.ts';
import { hachuraCobertura } from './rasterSoftware.ts';
import { filledRegionOps } from './regionOps.ts';
import type { Espessura } from './types.ts';
import { hatchPartsOf } from '../sheet/hatch.ts';
import { partsOf } from '../sheet/convert.ts';

const sq = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const projecao: Espessura = { widthPx: 1, papel: { mm: 0.18, escala: 100 } };
const base = { scale: 100, projecao, ink: '#111111', select: '#0a84ff', selected: false, paper: '#fbfbfa' };

function projectWith(types: FilledRegionType[]): Project {
  const p = createEmptyProject();
  p.filledRegionTypes = [...FILLED_REGION_TYPES_DEFAULT, ...types].map((t) => ({ ...t }));
  return p;
}
const custom = (patch: Partial<FilledRegionType>): FilledRegionType => ({ ...FILLED_REGION_TYPES_DEFAULT.find((t) => t.id === 'frt_grama')!, id: 'frt_teste', name: 'Teste', ...patch });

describe('desenho da região preenchida pelo tipo (filledRegionOps)', () => {
  it('região antiga (cor, sem tipo) mantém o preenchimento translúcido de sempre e ganha contorno', () => {
    const p = createEmptyProject();
    const region: DetailRegion = { id: 'dr_1', boundary: sq(0, 0, 4, 3), color: '#ff0000' };
    const { frente, atras } = filledRegionOps({ ...base, p, region });
    expect(atras.fills).toHaveLength(0);
    expect(frente.fills).toHaveLength(1);
    expect(frente.fills[0]).toMatchObject({ color: '#ff0000', alpha: 0.48 });
    expect(frente.fills[0]!.hatch).toBeUndefined();
    expect(frente.strokes.length).toBeGreaterThan(0);
  });

  it('hachura em mm de papel com ângulo, fundo transparente e furo no mesmo polígono', () => {
    const p = projectWith([custom({ hatch: 'diagonal', hatchSpacingMm: 3, hatchAngleDeg: 30, hatchLineMm: 0.2, background: null })]);
    const region: DetailRegion = { id: 'dr_1', typeId: 'frt_teste', boundary: sq(0, 0, 10, 10), holes: [sq(3, 3, 6, 6)] };
    const { frente } = filledRegionOps({ ...base, p, region });
    const hatch = frente.fills.find((f) => f.hatch);
    expect(hatch?.alpha).toBe(0);
    expect(hatch?.polygons).toHaveLength(1);
    expect(hatch?.polygons[0]).toHaveLength(2);
    expect(hatch?.hatch).toMatchObject({ kind: 'diagonal', angulo: 30, papel: { pitchMm: 3, lineMm: 0.2, escala: 100 } });
    // contorno do externo e do furo
    expect(frente.strokes.filter((s) => s.closed).length).toBe(2);
  });

  it('ângulo 0 não grava o campo (as hachuras sem giro saem como sempre)', () => {
    const p = projectWith([custom({ hatch: 'cross', hatchAngleDeg: 0 })]);
    const { frente } = filledRegionOps({ ...base, p, region: { id: 'dr_1', typeId: 'frt_teste', boundary: sq(0, 0, 5, 5) } });
    expect(frente.fills.find((f) => f.hatch)?.hatch).not.toHaveProperty('angulo');
  });

  it('atrás do modelo vai para a lista de trás; na frente, não', () => {
    const p = projectWith([]);
    const a = filledRegionOps({ ...base, p, region: { id: 'dr_1', typeId: 'frt_concreto', position: 'back', boundary: sq(0, 0, 5, 5) } });
    expect(a.atras.fills.length).toBeGreaterThan(0);
    expect(a.frente.fills).toHaveLength(0);
    const f = filledRegionOps({ ...base, p, region: { id: 'dr_2', typeId: 'frt_concreto', boundary: sq(0, 0, 5, 5) } });
    expect(f.atras.fills).toHaveLength(0);
    expect(f.frente.fills.length).toBeGreaterThan(0);
  });

  it('Máscara sem furo vira o polígono de máscara; com furo vira preenchimento com furo', () => {
    const p = createEmptyProject();
    const sem = filledRegionOps({ ...base, p, region: { id: 'dr_1', mask: true, boundary: sq(0, 0, 5, 5) } });
    expect(sem.frente.labels.some((l) => l.maskBoundary)).toBe(true);
    const com = filledRegionOps({ ...base, p, region: { id: 'dr_2', mask: true, boundary: sq(0, 0, 5, 5), holes: [sq(1, 1, 2, 2)] } });
    expect(com.frente.labels.some((l) => l.maskBoundary)).toBe(false);
    expect(com.frente.fills[0]!.polygons[0]).toHaveLength(2);
    expect(com.frente.fills[0]!.color).toBe(base.paper);
  });

  it('sem contorno não há traço; rótulo "ambos" sai com nome e área líquida', () => {
    const p = projectWith([custom({ borderStyleId: null, labelMode: 'both' })]);
    const { frente } = filledRegionOps({ ...base, p, region: { id: 'dr_1', typeId: 'frt_teste', boundary: sq(0, 0, 10, 10), holes: [sq(0, 0, 5, 10)] } });
    expect(frente.strokes).toHaveLength(0);
    const label = frente.labels.find((l) => l.text);
    expect(label?.text).toContain('Teste');
    expect(label?.text).toMatch(/50/);
  });

  it('selecionada, o contorno vai na cor de seleção mesmo sem estilo de contorno', () => {
    const p = projectWith([custom({ borderStyleId: null })]);
    const { frente } = filledRegionOps({ ...base, selected: true, p, region: { id: 'dr_1', typeId: 'frt_teste', boundary: sq(0, 0, 5, 5) } });
    expect(frente.strokes.length).toBeGreaterThan(0);
    expect(frente.strokes.every((s) => s.color === base.select)).toBe(true);
  });
});

describe('hachura girada (CPU, software e folha)', () => {
  const poly: Polygon = [sq(0, 0, 1, 1)];
  it('ângulo 0 devolve exatamente os segmentos de antes', () => {
    expect(hatchSegments(poly, 'diagonal', 0.1, 0)).toBe(hatchSegments(poly, 'diagonal', 0.1));
  });
  it('Horizontal girada em 90° dá retas verticais recortadas ao polígono', () => {
    const segs = hatchSegments([sq(0, 0, 1, 2)], 'horizontal', 0.1, 90);
    expect(segs.length).toBeGreaterThan(5);
    for (const s of segs) {
      expect(Math.abs(s.a.x - s.b.x)).toBeLessThan(1e-9);
      expect(Math.min(s.a.y, s.b.y)).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.max(s.a.y, s.b.y)).toBeLessThanOrEqual(2 + 1e-9);
    }
  });
  it('furo fica vazio no padrão girado', () => {
    const segs = hatchSegments([sq(0, 0, 10, 10), sq(3, 3, 7, 7)], 'diagonal', 0.5, 20);
    for (const s of segs) {
      const m = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
      expect(m.x > 3.01 && m.x < 6.99 && m.y > 3.01 && m.y < 6.99).toBe(false);
    }
  });
  it('Vidro: as três retas ficam deslocadas ao lado (deslocamento normal do padrão)', () => {
    const segs = hatchSegments([sq(0, 0, 4, 4)], 'glass', 0.1);
    const ys = new Set(segs.map((s) => Math.round(((s.a.y - s.a.x) / Math.SQRT2) * 1e4)));
    expect(ys.size).toBeGreaterThan(3);
  });
  it('o espelho em software gira o padrão como o gerador de CPU', () => {
    // Reta horizontal (kind 7 = madeira, passo 0,8·p) girada em 90° cobre onde a vertical cobriria.
    const zoom = 400;
    const sem = hachuraCobertura(7, 0.4, 0.123, zoom, 0, 0.05, 1.5, 2, 0.0125);
    const gir = hachuraCobertura(7, -0.123, 0.4, zoom, 0, 0.05, 1.5, 2, 0.0125, Math.PI / 2);
    expect(gir).toBeCloseTo(sem, 9);
  });
  it('folha: ângulo 90° vira retas verticais e o passo vem do tipo', () => {
    const polys = [[sq(0, 0, 20, 10)]];
    const h = hatchPartsOf(polys, 'horizontal', '#000', { lineMm: 0.13, dotMm: 0.3, pitchMm: 2 }, 90);
    expect(h.paths.length).toBeGreaterThanOrEqual(10);
    for (const pa of h.paths) expect(Math.abs(pa.pts[0]!.x - pa.pts[1]!.x)).toBeLessThan(1e-6);
  });
  it('folha: preenchimento transparente com hachura não pinta o fundo de branco', () => {
    const list = { background: '#fff', labels: [], strokes: [], fills: [{ polygons: [[sq(0, 0, 2, 2)]], color: '#000', alpha: 0, hatch: { kind: 'diagonal' as const, color: '#000', alpha: 1, papel: { pitchMm: 1, lineMm: 0.1, dotMm: 0.3, escala: 100 } } }] };
    const parts = partsOf(list, (q) => q, { bg: '#fff', ink: '#000', inkSoft: '#555', select: '#08f' } as never);
    expect(parts.fills.length).toBe(0);
    expect(parts.paths.length).toBeGreaterThan(0);
  });
});
