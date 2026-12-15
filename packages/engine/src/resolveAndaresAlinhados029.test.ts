import { describe, expect, it } from 'vitest';
import { createEmptyProject, makeLevel, makeWall, type Project, type Wall } from '@hestia/model';
import { multiArea } from '@hestia/geom';
import { resolveLevel } from './index.ts';

/**
 * Duas paredes alinhadas, uma em cada andar, ligadas por uma parede de pé-direito duplo que encosta na ponta das duas. O grupo reúne os dois
 * andares, mas a parede de cima não ocupa a altura da de baixo: cada uma mantém todas as suas camadas.
 */
function projeto(comAlta: boolean): Project {
  const base = createEmptyProject('Andares alinhados');
  const typeId = base.defaults.wallTypeId;
  const parede = (id: string, levelId: string, a: [number, number], b: [number, number], height: number, order: number): Wall =>
    ({ ...makeWall({ id, typeId, levelId, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, height }), order }) as Wall;
  const elements: Project['elements'] = {
    cima: parede('cima', 'lv_t', [0, 0], [6, 0], 2.8, 1),
    baixo: parede('baixo', 'lv_0', [0, 0], [6, 0], 2.8, 2),
    ...(comAlta ? { alta: parede('alta', 'lv_0', [6, 0], [6, 5], 5.8, 3) } : {}),
  };
  return { ...base, levels: [base.levels.find((l) => l.id === 'lv_0')!, makeLevel({ id: 'lv_t', name: 'Superior', elevation: 3 })], elements };
}

const areas = (p: Project, levelId: string, id: string): number[] => {
  const r = resolveLevel(p, levelId).walls as unknown as Record<string, { layers: Array<{ fragment: Parameters<typeof multiArea>[0] }> }> | Map<string, { layers: Array<{ fragment: Parameters<typeof multiArea>[0] }> }>;
  const w = r instanceof Map ? r.get(id) : r[id];
  return (w?.layers ?? []).map((l) => multiArea(l.fragment));
};

describe('resolveLevel: paredes alinhadas em andares diferentes', () => {
  it('a parede de baixo mantém todas as camadas, com a parede alta no mesmo grupo', () => {
    const p = projeto(true);
    const camadas = p.wallTypes[p.defaults.wallTypeId]!.layers.filter((l) => l.thickness > 1e-6);
    const baixo = areas(p, 'lv_0', 'baixo');
    expect(baixo).toHaveLength(camadas.length);
    camadas.forEach((c, k) => expect(baixo[k]! / (6 * c.thickness)).toBeGreaterThan(0.95));
  });

  it('a parede de cima também fica inteira', () => {
    const p = projeto(true);
    const total = p.wallTypes[p.defaults.wallTypeId]!.layers.reduce((s, l) => s + l.thickness, 0);
    expect(areas(p, 'lv_t', 'cima').reduce((s, a) => s + a, 0) / (6 * total)).toBeGreaterThan(0.95);
  });
});
