import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@hestia/geom';
import { DEFAULT_AREA_GRAPHICS, DEFAULT_TAG_FIELDS, ProjectStore, createEmptyProject, makeRoom, makeWall, type AreaPlan } from '@hestia/model';
import { areaTablePartsOf } from './viewports.ts';

const ring = (pts: Array<[number, number]>): Vec2[] => pts.map(([x, y]) => ({ x, y }));

function projetoComArea(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('Áreas'));
  const pts = ring([[0, 0], [0, 5], [4, 5], [4, 0]]);
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b, locationLine: 'finishInterior' }) });
  });
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: 'lv_0', name: 'Sala', number: '101', point: { x: 2, y: 2.5 } }) });
  const plan: AreaPlan = {
    id: 'ap1',
    name: 'Área',
    levelId: 'lv_0',
    scale: 50,
    graphics: { ...DEFAULT_AREA_GRAPHICS, tagDefault: { ...DEFAULT_AREA_GRAPHICS.tagDefault, fields: [...DEFAULT_TAG_FIELDS] } },
    tags: [],
  };
  s.exec({ type: 'addAreaPlan', plan });
  return s;
}

describe('quadro de áreas: linha separadora das linhas de resumo (D-9)', () => {
  it('nenhuma linha horizontal separadora atravessa o texto das linhas de resumo', () => {
    const s = projetoComArea();
    const parts = areaTablePartsOf(s.project, { id: 'v', view: { kind: 'areaTable' }, at: { x: 20, y: 20 }, size: { w: 160, h: 120 }, scale: 100 });
    const resumos = parts.texts.filter((t) => t.text.startsWith('Área fechada') || t.text.startsWith('Externas computadas') || t.text.startsWith('Área construída'));
    expect(resumos.length).toBe(3);
    const horizontais = parts.paths.filter((p) => p.pts.length === 2 && p.pts[0]!.y === p.pts[1]!.y).map((p) => p.pts[0]!.y);
    for (const r of resumos) {
      const baixo = r.at.y - 0.2;
      const alto = r.at.y + r.sizeMm + 0.2;
      for (const y of horizontais) {
        expect(y < baixo || y > alto, `linha em y=${y} risca "${r.text}" (base ${r.at.y}, altura ${r.sizeMm})`).toBe(true);
      }
    }
  });
});
