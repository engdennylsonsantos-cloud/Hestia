import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPENING_TYPES,
  ProjectStore,
  createEmptyProject,
  duplicateOpeningType,
  makeWall,
  openingSpanOf,
  type Opening,
  type OpeningType,
  type Project,
} from '@hestia/model';
import { frameOfWall, openingGeometry } from './resolve.ts';
import { buildOpeningModel, partTransformed, slicePartsAtZ } from './openingModel.ts';
import { CLOSED, type OpeningPart } from './openingModelTypes.ts';
import { openingPlanPaths, type OpeningPlanOptions } from './openingPlan.ts';
import { buildOpeningSchedule } from './openingSchedule.ts';
import { buildOpeningPartsSchedule } from './openingPartQuantities.ts';

const tipo = (id: string): OpeningType => {
  const t = DEFAULT_OPENING_TYPES.find((x) => x.id === id);
  if (!t) throw new Error(`tipo ausente: ${id}`);
  return t;
};

function cenaCom(t: OpeningType): { p: Project; o: Opening; m: ReturnType<typeof buildOpeningModel> } {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'upsertOpeningType', openingType: t });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 8, y: 0 } }) });
  s.exec({
    type: 'addOpening',
    opening: { id: 'v', kind: t.kind, typeId: t.id, hostId: 'w', offset: 4, flipHand: false, flipFacing: false, sillOverride: null, mark: '' },
  });
  const p = s.project;
  const o = p.elements.v as Opening;
  const f = frameOfWall(p, 'w')!;
  const g = openingGeometry(p, o, f);
  return { p, o, m: buildOpeningModel(p, o, g, f) };
}

const plano = (over: Partial<OpeningPlanOptions> = {}): OpeningPlanOptions => ({
  detail: 'mid',
  angle: Math.PI / 2,
  planDisplay: 'symbolic',
  showSwing: true,
  swingStyle: 'arc',
  cutZ: 1,
  ...over,
});
const de = (parts: OpeningPart[], role: OpeningPart['role']) => parts.filter((x) => x.role === role);

describe('porta de correr de 2, 3, 4 e 6 folhas: modelo, planta, corte/elevação e quantitativo', () => {
  it('cada contagem gera suas folhas, com fixas e móveis coerentes', () => {
    const base = tipo('ot_pc160');
    for (const n of [2, 3, 4, 6] as const) {
      const t: OpeningType = { ...base, id: `ot_correr_${n}`, leaves: n };
      const { m } = cenaCom(t);
      const folhas = de(m.parts, 'leaf');
      expect(folhas, String(n)).toHaveLength(n);
      expect(m.openings.filter((x) => x.kind === 'slide'), String(n)).toHaveLength(n);
      const moveis = folhas.filter((x) => x.motion?.kind === 'slide' && x.motion.travel > 0);
      const fixas = folhas.filter((x) => x.motion?.kind === 'slide' && x.motion.travel === 0);
      expect(moveis.length, String(n)).toBeGreaterThan(0);
      expect(fixas.length, String(n)).toBeGreaterThan(0);
      expect(moveis.length + fixas.length, String(n)).toBe(n);
      for (const p of moveis) expect(Math.abs((p.motion as Extract<NonNullable<typeof p.motion>, { kind: 'slide' }>).dt)).toBe(1);
      for (const p of fixas) expect((p.motion as Extract<NonNullable<typeof p.motion>, { kind: 'slide' }>).dt).toBe(0);
      // Aberta, cada folha continua dentro do vão.
      for (const p of folhas) {
        const aberta = partTransformed(p, { angle: 0, slide: 1 }).center.t;
        expect(Math.abs(aberta), `${n} ${p.id}`).toBeLessThanOrEqual(m.width / 2 + 1e-9);
      }
    }
  });

  it('a planta desenha N folhas, trilhos e seta; o corte no plano médio encontra as N folhas', () => {
    const base = tipo('ot_pc160');
    for (const n of [2, 3, 4, 6] as const) {
      const t: OpeningType = { ...base, id: `ot_correr_planta_${n}`, leaves: n };
      const { m } = cenaCom(t);
      const paths = openingPlanPaths(m, plano());
      expect(paths.filter((x) => x.role === 'leaf' && x.closed), String(n)).toHaveLength(n);
      expect(paths.filter((x) => x.role === 'track').length, String(n)).toBeGreaterThan(0);
      expect(paths.some((x) => x.role === 'arrow'), String(n)).toBe(true);
      const corte = slicePartsAtZ(m, 1, CLOSED).filter((r) => r.part.role === 'leaf');
      expect(new Set(corte.map((r) => r.part.leaf)).size, String(n)).toBe(n);
    }
  });

  it('o quadro e o quantitativo de peças contam as N folhas', () => {
    const base = tipo('ot_pc160');
    for (const n of [3, 4, 6] as const) {
      const t: OpeningType = { ...base, id: `ot_correr_quadro_${n}`, leaves: n };
      const { p } = cenaCom(t);
      const linha = buildOpeningSchedule(p).rows[0]!;
      expect(linha.leaves, String(n)).toBe(n);
      expect(linha.familyName, String(n)).toBe('Porta de correr');
      expect(linha.width, String(n)).toBeCloseTo(1.6, 9);
      const pecas = buildOpeningPartsSchedule(p)[0]!;
      expect(pecas.unit.leaf?.count, String(n)).toBe(n);
      expect(pecas.leafVolume, String(n)).toBeGreaterThan(0);
    }
  });
});

describe('estilos de folha boards e fullglass: modelo, planta, corte/elevação e quantitativo', () => {
  const base = tipo('ot_p90');

  it('boards: folha sólida com tábuas verticais em relevo de 3 mm nas duas faces', () => {
    const { m, p } = cenaCom({ ...base, id: 'ot_pbords', leafStyle: 'boards' });
    const folha = de(m.parts, 'leaf')[0]!;
    const tabuas = de(m.parts, 'leafPanel');
    expect(tabuas.length).toBeGreaterThan(0);
    for (const t of tabuas) {
      expect(t.box.s0).toBeCloseTo(folha.box.s0 - 0.003, 9);
      expect(t.box.s1).toBeCloseTo(folha.box.s1 + 0.003, 9);
      expect(t.box.z0).toBeCloseTo(folha.box.z0, 9);
      expect(t.box.z1).toBeCloseTo(folha.box.z1, 9);
      expect(t.box.t1 - t.box.t0).toBeLessThan(t.box.z1 - t.box.z0);
    }
    const paths = openingPlanPaths(m, plano());
    expect(paths.some((x) => x.role === 'leaf' && x.closed)).toBe(true);
    const pecas = buildOpeningPartsSchedule(p)[0]!;
    expect(pecas.unit.leafPanel?.count).toBe(tabuas.length);
  });

  it('fullglass: quadro fino de 3 cm nas quatro bordas, vidro inteiro e puxador padrão', () => {
    const { m, p } = cenaCom({ ...base, id: 'ot_pfull', leafStyle: 'fullglass' });
    const barras = de(m.parts, 'leaf');
    expect(barras).toHaveLength(4);
    const esquerda = barras.find((x) => x.id === 'leaf-0-left')!;
    const topo = barras.find((x) => x.id === 'leaf-0-top')!;
    expect(esquerda.box.t1 - esquerda.box.t0).toBeCloseTo(0.03, 9);
    expect(topo.box.z1 - topo.box.z0).toBeCloseTo(0.03, 9);
    const vidros = de(m.parts, 'glass');
    expect(vidros).toHaveLength(1);
    expect(vidros[0]!.box.t1 - vidros[0]!.box.t0).toBeGreaterThan(0.7);
    expect(de(m.parts, 'handle').length).toBeGreaterThan(0);
    const paths = openingPlanPaths(m, plano({ detail: 'high' }));
    expect(paths.some((x) => x.role === 'leaf' && x.closed)).toBe(true);
    expect(paths.some((x) => x.role === 'glass')).toBe(true);
    const pecas = buildOpeningPartsSchedule(p)[0]!;
    expect(pecas.unit.glass?.count).toBe(1);
    expect(pecas.glassArea).toBeGreaterThan(0);
  });
});

describe('porta copiada do catálogo: a geometria segue as próprias medidas', () => {
  it('cópia da P-96 com largura +0,40 e altura +0,20 muda vão, modelo e planta pelos mesmos valores', () => {
    const s = new ProjectStore(createEmptyProject());
    const original = s.project.openingTypes.ot_pcorrer4_320x210!;
    const copia = duplicateOpeningType(s.project, original.id, 'pt');
    s.exec({ type: 'upsertOpeningType', openingType: { ...copia, width: 3.6, height: 2.3 } });
    const salvo = s.project.openingTypes[copia.id]!;
    const antes = openingSpanOf(original);
    const depois = openingSpanOf(salvo);
    expect(depois.width - antes.width).toBeCloseTo(0.4, 9);
    expect(depois.height - antes.height).toBeCloseTo(0.2, 9);

    const scene = cenaCom(salvo);
    expect(scene.m.width).toBeCloseTo(depois.width, 9);
    expect(scene.m.height).toBeCloseTo(depois.height, 9);
    const paths = openingPlanPaths(scene.m, plano({ detail: 'high' }));
    expect(paths.filter((x) => x.role === 'leaf' && x.closed)).toHaveLength(2);
    expect(paths.some((x) => x.role === 'glass')).toBe(true);
  });
});
