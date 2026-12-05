import { describe, expect, it } from 'vitest';
import { createEmptyProject, makeWall, ProjectStore, type Opening, type OpeningType } from '@hestia/model';
import { buildOpeningModel, partTransformed } from './openingModel.ts';
import { frameOfWall, openingGeometry } from './resolve.ts';
import type { OpeningModel, OpeningPart } from './openingModelTypes.ts';

const base = createEmptyProject().openingTypes.ot_pd120!;
const camarao6: OpeningType = {
  ...base,
  id: 'ot_camarao6_teste',
  name: 'Porta camarão 6 folhas 240 x 210',
  width: 2.4,
  height: 2.1,
  leaves: 6,
  handle: 'pull',
};

function cena(): { m: OpeningModel; t: OpeningType } {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'upsertOpeningType', openingType: camarao6 });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 8, y: 0 } }) });
  s.exec({
    type: 'addOpening',
    opening: {
      id: 'v',
      kind: 'door',
      typeId: camarao6.id,
      hostId: 'w',
      offset: 4,
      flipHand: false,
      flipFacing: false,
      sillOverride: null,
      mark: '',
    },
  });
  const p = s.project;
  const o = p.elements.v as Opening;
  const f = frameOfWall(p, 'w')!;
  return { m: buildOpeningModel(p, o, openingGeometry(p, o, f), f), t: p.openingTypes[camarao6.id]! };
}

const folhas = (m: OpeningModel): OpeningPart[] => m.parts.filter((p) => p.role === 'leaf');

/** Centro das duas faces de topo da folha (arestas de t0 e t1) no estado pedido. */
function faces(part: OpeningPart, angle: number): { t0: { t: number; s: number }; t1: { t: number; s: number } } {
  const ob = partTransformed(part, { angle, slide: 0 });
  const media = (idx: number[]) => {
    let t = 0;
    let s = 0;
    for (const i of idx) {
      t += ob.corners[i]!.t;
      s += ob.corners[i]!.s;
    }
    return { t: t / idx.length, s: s / idx.length };
  };
  return { t0: media([0, 3, 4, 7]), t1: media([1, 2, 5, 6]) };
}

describe('camarão de 6 folhas no modelo único', () => {
  it('gera 6 painéis de folha com larguras iguais que somam a largura útil (2,30 m)', () => {
    const { m } = cena();
    const fs = folhas(m);
    expect(fs).toHaveLength(6);
    const larguras = fs.map((p) => p.box.t1 - p.box.t0);
    for (const largura of larguras) expect(largura).toBeCloseTo(0.383333333, 9);
    expect(larguras.reduce((a, b) => a + b, 0)).toBeCloseTo(2.3, 9);
    expect(Math.min(...fs.map((p) => p.box.t0))).toBeCloseTo(-1.15, 9);
    expect(Math.max(...fs.map((p) => p.box.t1))).toBeCloseTo(1.15, 9);
  });

  it('nenhuma folha sai do vão quando fechada', () => {
    const { m } = cena();
    for (const p of folhas(m)) {
      expect(Math.abs(p.box.t0)).toBeLessThanOrEqual(1.2 + 1e-9);
      expect(Math.abs(p.box.t1)).toBeLessThanOrEqual(1.2 + 1e-9);
      expect(p.box.z0).toBeGreaterThanOrEqual(-1e-9);
      expect(p.box.z1).toBeLessThanOrEqual(2.1 + 1e-9);
    }
  });

  it('cada painel dobra em cadeia e mantém a largura na abertura (70°)', () => {
    const { m, t } = cena();
    const fs = folhas(m);
    const angle = ((t.angle3d ?? 70) * Math.PI) / 180;
    const indices = new Set<number>();
    for (const p of fs) {
      expect(p.motion?.kind).toBe('fold');
      if (p.leaf !== undefined) indices.add(p.leaf);
      const f = faces(p, angle);
      expect(Math.hypot(f.t1.t - f.t0.t, f.t1.s - f.t0.s)).toBeCloseTo(0.383333333, 9);
    }
    expect([...indices].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('tem puxador preso à folha e o modelo é determinístico', () => {
    const { m } = cena();
    expect(m.parts.filter((p) => p.role === 'handle').length).toBeGreaterThan(0);
    expect(new Set(m.parts.map((p) => p.id)).size).toBe(m.parts.length);
    expect(cena().m).toEqual(m);
  });
});
