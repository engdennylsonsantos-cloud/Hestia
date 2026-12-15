import { describe, expect, it } from 'vitest';
import {
  ProjectStore,
  createEmptyProject,
  duplicateOpeningType,
  makeWall,
  openingSpanOf,
  type Opening,
  type OpeningType,
} from '@hestia/model';
import { frameOfWall, openingGeometry } from './resolve.ts';
import { buildOpeningModel } from './openingModel.ts';

/* Regressão: ao copiar uma porta do catálogo e mudar largura e altura, a folha acompanha as medidas novas. */
function cenaCom(t: OpeningType) {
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
  return buildOpeningModel(p, o, g, f);
}

function copiaEditada(id: string, patch: Partial<OpeningType>): { salvo: OpeningType; antes: OpeningType } {
  const s = new ProjectStore(createEmptyProject());
  const antes = s.project.openingTypes[id]!;
  const copia = duplicateOpeningType(s.project, id, 'pt');
  s.exec({ type: 'upsertOpeningType', openingType: { ...copia, ...patch } });
  return { salvo: s.project.openingTypes[copia.id]!, antes };
}

describe('porta copiada do catálogo acompanha a largura e a altura novas', () => {
  it('porta com lateral fixa (80 → 120 x 240): a folha cresce em vez de manter a medida do catálogo', () => {
    const { salvo, antes } = copiaEditada('ot_plat40e_80', { width: 1.2, height: 2.4 });
    expect(antes.width).toBe(0.8);
    expect(antes.height).toBe(2.1);
    expect(openingSpanOf(salvo).width).toBeCloseTo(1.73, 9);
    expect(openingSpanOf(salvo).height).toBeCloseTo(2.45, 9);
    expect(salvo.composition!.nominal.width).toBeCloseTo(1.2, 9);
    expect(salvo.composition!.nominal.height).toBeCloseTo(2.4, 9);

    const m = cenaCom(salvo);
    expect(m.width).toBeCloseTo(1.73, 9);
    expect(m.height).toBeCloseTo(2.45, 9);
    const folha = m.parts.find((x) => x.role === 'leaf')!;
    expect(folha.box.t1 - folha.box.t0).toBeCloseTo(1.202, 3);
    expect(folha.box.z1 - folha.box.z0).toBeCloseTo(2.404, 3);
  });

  it('porta com bandeira fixa (altura +0,30 e largura +0,30): a folha acompanha e a bandeira continua fixa', () => {
    const { salvo } = copiaEditada('ot_pband40_90', { width: 1.2, height: 2.4 });
    expect(openingSpanOf(salvo).width).toBeCloseTo(1.28, 9);
    expect(openingSpanOf(salvo).height).toBeCloseTo(2.9, 9);

    const m = cenaCom(salvo);
    const folha = m.parts.find((x) => x.role === 'leaf')!;
    expect(folha.box.t1 - folha.box.t0).toBeCloseTo(1.202, 3);
    expect(folha.box.z1 - folha.box.z0).toBeCloseTo(2.404, 3);
    const bandeira = m.parts.find((x) => x.role === 'glass')!;
    expect(bandeira.box.z1 - bandeira.box.z0).toBeCloseTo(0.4, 9);
  });
});
