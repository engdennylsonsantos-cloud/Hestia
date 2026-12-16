import { describe, expect, it } from 'vitest';
import { createEmptyProject, makePool, makeTerrain } from '@hestia/model';
import { exportarCenaComKernel } from './exportarCenaProjeto.ts';

describe('exportarCenaComKernel', () => {
  it('gera malhas reais de terreno (TER) e piscina + luzes subaquáticas usando o kernel WASM', async () => {
    const p = createEmptyProject();
    p.elements.TER_1 = {
      ...makeTerrain({
        id: 'TER_1',
        levelId: 'lv_0',
        pontos: [
          -10, -10, 0.2,
          20, -10, 0.2,
          20, 20, -0.4,
          -10, 20, -0.4,
        ],
      }),
      order: 1,
    };
    p.elements.PIS_1 = {
      ...makePool({
        id: 'PIS_1',
        typeId: 'pool_prainha',
        levelId: 'lv_0',
        params: { width: 8, length: 4, center: { x: 4, y: 8 }, rotation: 0 },
      }),
      order: 2,
    };

    const exp = await exportarCenaComKernel(p);
    const ter = exp.cena.entities.find((e) => e.id === 'TER_1');
    const pis = exp.cena.entities.find((e) => e.id === 'PIS_1');
    expect(ter).toBeDefined();
    expect(ter!.mesh?.indexCount ?? 0).toBeGreaterThan(0);
    expect(exp.cena.terrain?.entityId).toBe('TER_1');

    expect(pis).toBeDefined();
    expect(pis!.mesh?.indexCount ?? 0).toBeGreaterThan(0);

    const luzesPiscina = (exp.cena.lights ?? []).filter((l) => l.id.startsWith('luz:piscina:PIS_1:'));
    expect(luzesPiscina.length).toBeGreaterThanOrEqual(2);
    expect(luzesPiscina[0]!.color).toBe('#6ee4ff');
  });
});
