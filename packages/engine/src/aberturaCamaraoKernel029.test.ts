import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import { createEmptyProject, makeWall, ProjectStore, type Project } from '@hestia/model';
import { computeSection } from './section.ts';
import { instalarDespachoKernel } from './kernelDespacho.ts';
import { resolveLevel } from './resolve.ts';

let ger: GerenciadorKernelV2;

beforeAll(async () => {
  ger = await GerenciadorKernelV2.dosBytes(readFileSync(new URL('../../geom/assets/geom_wasm.wasm', import.meta.url)));
  instalarDespachoKernel({ gerenciador: () => ger, config: () => ({ fatiaA: true, fatiaB: true, sombra: false }) });
});

function projetoCom(tipoId: string): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 1 }, b: { x: 7, y: 1 } }) });
  s.exec({
    type: 'addOpening',
    opening: { id: 'op', kind: 'door', typeId: tipoId, hostId: 'w', offset: 3.5, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } as never,
  });
  return s.project;
}

describe('aberturas camarão no kernel v2: 2, 4 e 6 folhas', () => {
  const tipos = ['ot_pcamarao2_160', 'ot_pcamarao4_240', 'ot_pcamarao4_280x220', 'ot_pcamarao6_400x220'] as const;

  for (const tipoId of tipos) {
    it(`resolver_nivel aceita o tipo ${tipoId} sem erro de entrada`, () => {
      const p = projetoCom(tipoId);
      expect(() => resolveLevel(p, 'lv_0')).not.toThrow();
      const r = resolveLevel(p, 'lv_0');
      expect(r.walls['w']).toBeDefined();
    });
  }

  it('camarão de 6 folhas atravessa planta, corte e elevação sem erro', () => {
    const p = projetoCom('ot_pcamarao6_400x220');
    expect(() => resolveLevel(p, 'lv_0')).not.toThrow();
    const corte = computeSection(p, { a: { x: 3.5, y: -2 }, b: { x: 3.5, y: 4 }, depth: 6 });
    const elev = computeSection(p, { a: { x: -1, y: -2 }, b: { x: 8, y: -2 }, depth: 8 });
    expect(corte.openings.length).toBeGreaterThanOrEqual(1);
    expect(elev.openings.length).toBeGreaterThanOrEqual(1);
  });
});
