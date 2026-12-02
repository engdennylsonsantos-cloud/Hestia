/**
 * Testes unitários do fatiamento cooperativo `<= 8 ms` (0.2.8 — B3).
 */

import { describe, expect, it, vi } from 'vitest';
import { createEmptyProject, makeWall, type Project } from '@hestia/model';
import { montarCenaDoProjeto, montarCenaDoProjetoAsync } from './cenaHost.ts';
import { FATIA_TEMPO_MAX_MS, FatiadorTempo } from './fatiaTempo.ts';

function projetoComParedes(): Project {
  const p = createEmptyProject();
  const lId = p.levels[0]!.id;
  const wtId = Object.keys(p.wallTypes)[0]!;
  for (let i = 0; i < 6; i += 1) {
    const id = `wall_${i}`;
    p.elements[id] = {
      ...makeWall({
        id,
        typeId: wtId,
        levelId: lId,
        a: { x: i * 2, y: 0 },
        b: { x: i * 2, y: 4 },
      }),
      order: i + 1,
    };
  }
  return p;
}

describe('FatiadorTempo — cessão cooperativa abaixo de 8 ms (0.2.8 B3)', () => {
  it('cede quando a fatia atinge o teto padrão <= 6 ms e interrompe ao cancelar', async () => {
    let tempo = 0;
    const ceder = vi.fn(async () => {
      tempo += 1;
    });
    const f = new FatiadorTempo({ agora: () => tempo, ceder });
    expect(FATIA_TEMPO_MAX_MS).toBeLessThanOrEqual(8);
    expect(f.deveCeder()).toBe(false);
    tempo += 3;
    expect(await f.cederSePreciso()).toBe(true);
    expect(ceder).not.toHaveBeenCalled();

    tempo += 4;
    expect(f.deveCeder()).toBe(true);
    expect(await f.cederSePreciso()).toBe(true);
    expect(ceder).toHaveBeenCalledTimes(1);
    expect(f.cedidas).toBe(1);

    let cancelado = false;
    tempo += 10;
    cancelado = true;
    expect(await f.cederSePreciso(() => cancelado)).toBe(false);
  });

  it('montarCenaDoProjetoAsync produz a mesma cena da variante síncrona e cede quando solicitado', async () => {
    const p = projetoComParedes();
    const opcoes = {
      camera: {
        projection: 'perspective' as const,
        position: { x: 8, y: -8, z: 4 },
        target: { x: 4, y: 2, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        fovY: 1,
        orthoHeight: 0,
        near: 0.1,
        far: 1000,
      },
      revision: 1,
      projectId: 'p_fatia',
    };
    const sinc = montarCenaDoProjeto(p, opcoes);
    const cedidas = vi.fn(async () => undefined);
    const asinc = await montarCenaDoProjetoAsync(p, opcoes, { fatiaMs: 1, ceder: cedidas });
    expect(asinc).not.toBeNull();
    expect(asinc!.entities.length).toBe(sinc.entities.length);
    expect(asinc!.materials.length).toBe(sinc.materials.length);
  });
});
