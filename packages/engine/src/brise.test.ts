import { describe, expect, it } from 'vitest';
import { createEmptyProject, makeBrise, type Brise, type Project } from '@hestia/model';
import { buildBriseSchedule, briseProjectSummary } from './briseSchedule.ts';
import { sectionOfBrise } from './sectionBrise.ts';
import { computeSection } from './section.ts';

function projeto(): Project {
  return createEmptyProject('Teste');
}

const bVertical = (over: Partial<Brise> = {}) =>
  makeBrise({ id: 'b1', levelId: 'lv_0', typeId: 'brise_ripado_vertical', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, mark: 'BR-01', ...over });

describe('quantitativos do brise', () => {
  it('a tabela soma área, ripas, montantes, volumes e custo e traz nome do tipo e nível', () => {
    const p = projeto();
    p.elements.b1 = { ...bVertical(), order: 1 };
    p.elements.b2 = { ...makeBrise({ id: 'b2', levelId: 'lv_0', typeId: 'brise_ripado_horizontal', a: { x: 0, y: 2 }, b: { x: 2, y: 2 } }), order: 2 };
    p.tiposBrise!['brise_ripado_horizontal'] = { ...p.tiposBrise!['brise_ripado_horizontal']!, cost: 40 };
    const s = buildBriseSchedule(p);
    expect(s.rows.map((r) => r.briseId)).toEqual(['b1', 'b2']);
    expect(s.rows[0]!.typeName).toBe('Ripado vertical de madeira');
    expect(s.rows[1]!.typeName).toBe('Ripado horizontal de madeira');
    expect(s.rows[0]!.levelName.length).toBeGreaterThan(0);
    const a = s.rows[0]!;
    expect(a.areaPainel).toBeCloseTo(11.2, 12);
    expect(a.ripas).toBe(40);
    expect(a.comprimentoRipas).toBeCloseTo(112, 12);
    expect(a.volumeRipas).toBeCloseTo(0.168, 12);
    expect(a.montantes).toBe(4);
    expect(a.volumeMontantes).toBeCloseTo(0.028, 12);
    const b = s.rows[1]!;
    expect(b.areaPainel).toBeCloseTo(5.6, 12);
    expect(b.ripas).toBe(28);
    expect(b.comprimentoRipas).toBeCloseTo(56, 12);
    expect(b.volumeRipas).toBeCloseTo(0.084, 12);
    expect(b.montantes).toBe(3);
    expect(b.volumeMontantes).toBeCloseTo(0.021, 12);
    expect(b.custo).toBeCloseTo(224, 12);
    expect(s.totals).toMatchObject({ count: 2, ripas: 68, montantes: 7 });
    expect(s.totals.areaPainel).toBeCloseTo(16.8, 12);
    expect(s.totals.volumeTotal).toBeCloseTo(0.301, 12);
    expect(s.totals.custo).toBeCloseTo(224, 12);
  });

  it('o resumo do projeto separa volumes por material', () => {
    const p = projeto();
    p.elements.b1 = { ...bVertical(), order: 1 };
    const r = briseProjectSummary(p);
    expect(r.count).toBe(1);
    expect(r.areaPainel).toBeCloseTo(11.2, 12);
    expect(r.volumeRipas).toBeCloseTo(0.168, 12);
    expect(r.volumeMontantes).toBeCloseTo(0.028, 12);
    expect(r.volumeTotal).toBeCloseTo(0.196, 12);
    expect(r.materiais['mat_madeira']).toBeCloseTo(0.168, 12);
    expect(r.materiais['mat_aco']).toBeCloseTo(0.028, 12);
  });
});

describe('brise no corte e na elevação', () => {
  it('corte paralelo ao painel corta as 40 ripas verticais', () => {
    const p = projeto();
    const b = { ...bVertical(), order: 1 };
    p.elements.b1 = b;
    const sec = sectionOfBrise(p, 'lv_0', { a: { x: 0, y: 0.15 }, b: { x: 4, y: 0.15 }, depth: 1 });
    expect(sec.cut).toHaveLength(40);
    expect(sec.cut.every((c) => c.materialId === 'mat_madeira')).toBe(true);
    const ring = sec.cut[0]!.polygon[0]!;
    expect(ring).toHaveLength(4);
    expect(ring[0]!.x).toBeCloseTo(0.025, 12);
    expect(ring[0]!.y).toBeCloseTo(0, 12);
    expect(ring[1]!.x).toBeCloseTo(0.075, 12);
    expect(ring[1]!.y).toBeCloseTo(0, 12);
    expect(ring[2]!.x).toBeCloseTo(0.075, 12);
    expect(ring[2]!.y).toBeCloseTo(2.8, 12);
    expect(ring[3]!.x).toBeCloseTo(0.025, 12);
    expect(ring[3]!.y).toBeCloseTo(2.8, 12);
    expect(sec.zMin).toBe(0);
    expect(sec.zMax).toBe(2.8);
  });

  it('corte transversal no meio de uma ripa corta só aquela ripa (espessura do painel × altura)', () => {
    const p = projeto();
    const b = { ...bVertical({ cotaBase: 0.5 }), order: 1 };
    p.elements.b1 = b;
    const sec = sectionOfBrise(p, 'lv_0', { a: { x: 0.06, y: -1 }, b: { x: 0.06, y: 1 }, depth: 0.05 });
    expect(sec.cut).toHaveLength(1);
    const xs = sec.cut[0]!.polygon[0]!.map((q) => q.x);
    const ys = sec.cut[0]!.polygon[0]!.map((q) => q.y);
    expect(Math.min(...xs)).toBeCloseTo(1.135, 12);
    expect(Math.max(...xs)).toBeCloseTo(1.165, 12);
    expect(Math.min(...ys)).toBeCloseTo(0.5, 12);
    expect(Math.max(...ys)).toBeCloseTo(3.3, 12);
  });

  it('corte paralelo ao painel de ripas horizontais corta as 28 ripas (4 m × 0,05 m cada)', () => {
    const p = projeto();
    p.tiposBrise!['brise_ripado_horizontal'] = { ...p.tiposBrise!['brise_ripado_horizontal']!, estrutura: null };
    p.elements.b1 = { ...bVertical({ typeId: 'brise_ripado_horizontal' }), order: 1 };
    const sec = sectionOfBrise(p, 'lv_0', { a: { x: 0, y: 0.15 }, b: { x: 4, y: 0.15 }, depth: 1 });
    expect(sec.cut).toHaveLength(28);
    const ring = sec.cut[0]!.polygon[0]!;
    expect(Math.min(...ring.map((q) => q.x))).toBeCloseTo(0, 12);
    expect(Math.max(...ring.map((q) => q.x))).toBeCloseTo(4, 12);
    expect(Math.min(...ring.map((q) => q.y))).toBeCloseTo(0.025, 12);
    expect(Math.max(...ring.map((q) => q.y))).toBeCloseTo(0.075, 12);
  });

  it('elevação (linha fora do painel) projeta as 40 ripas e os 4 montantes, sem corte', () => {
    const p = projeto();
    p.elements.b1 = { ...bVertical(), order: 1 };
    const sec = sectionOfBrise(p, 'lv_0', { a: { x: 0, y: -2 }, b: { x: 4, y: -2 }, depth: 4 });
    expect(sec.cut).toEqual([]);
    expect(sec.beyond).toHaveLength(44);
    expect(sec.beyond.filter((x) => x.materialId === 'mat_madeira')).toHaveLength(40);
    expect(sec.beyond.filter((x) => x.materialId === 'mat_aco')).toHaveLength(4);
    expect(sec.zMin).toBe(0);
    expect(sec.zMax).toBe(2.8);
  });

  it('computeSection integra o brise com origem briseId no corte do nível', () => {
    const p = projeto();
    p.elements.b1 = { ...bVertical(), order: 1 };
    const r = computeSection(p, { a: { x: 0, y: 0.15 }, b: { x: 4, y: 0.15 }, depth: 1 }, ['lv_0']);
    const cut = r.cut.flatMap((c) => c.polygons.map((poly) => ({ poly, sources: c.sources })));
    expect(cut.length).toBeGreaterThan(0);
    expect(r.cut.some((c) => c.sources.some((s) => s.briseId === 'b1'))).toBe(true);
  });
});
