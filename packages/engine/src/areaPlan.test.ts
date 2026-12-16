import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@hestia/geom';
import { ProjectStore, createEmptyProject, makeRoom, makeWall, type AreaPlan } from '@hestia/model';
import { DEFAULT_AREA_GRAPHICS, DEFAULT_TAG_FIELDS, roomCategories } from '@hestia/model';
import { areaTableAllRows, floorFootprint, levelAreaSummary } from './areaPlan.ts';

/**
 * Casa 10 × 8 m com paredes de 18,4 cm (face interna no eixo), pátio interno de 2 × 2 m fechado por paredes e
 * varanda de 6 × 3 m fora da parede sul, delimitada por linhas de separação. A face externa da parede fica a 0,184 m
 * do eixo, então o contorno da casa é 10,368 × 8,368 m e o pátio é um vazio de 4 m².
 */
const ring = (pts: Array<[number, number]>): Vec2[] => pts.map(([x, y]) => ({ x, y }));

function addRing(s: ProjectStore, pts: Vec2[], prefix: string): void {
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    s.exec({ type: 'addWall', wall: makeWall({ id: `${prefix}_${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b, locationLine: 'finishInterior' }) });
  });
}

function plan(over: Partial<AreaPlan> = {}): AreaPlan {
  return {
    id: 'ap1',
    name: 'Planta de área — Térreo',
    levelId: 'lv_0',
    scale: 50,
    graphics: { ...DEFAULT_AREA_GRAPHICS, tagDefault: { ...DEFAULT_AREA_GRAPHICS.tagDefault, fields: [...DEFAULT_TAG_FIELDS] } },
    tags: [],
    ...over,
  };
}

function casaComVarandaEPatio(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  // Casa: anel horário; a face interna (finishInterior) coincide com o eixo.
  addRing(s, ring([[0, 0], [0, 8], [10, 8], [10, 0]]), 'casa');
  // Pátio interno: anel horário de 2 × 2 m; as paredes ficam para fora do vazio.
  addRing(s, ring([[4, 3], [4, 5], [6, 5], [6, 3]]), 'patio');
  // Varanda fora da parede sul: parapeito ao sul e linhas de separação nas laterais (onde não há parede).
  s.exec({ type: 'addWall', wall: makeWall({ id: 'parapeito', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 8, y: -3 }, b: { x: 2, y: -3 }, locationLine: 'finishInterior' }) });
  s.exec({ type: 'addRoomSeparator', levelId: 'lv_0', separator: { id: 'sep_o', a: { x: 2, y: -3.05 }, b: { x: 2, y: -0.05 } } });
  s.exec({ type: 'addRoomSeparator', levelId: 'lv_0', separator: { id: 'sep_l', a: { x: 8, y: -0.05 }, b: { x: 8, y: -3.05 } } });
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'sala', levelId: 'lv_0', name: 'Sala', number: '101', point: { x: 2, y: 2 }, categoryId: 'rc_sala' }) });
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'varanda', levelId: 'lv_0', name: 'Varanda', number: '102', point: { x: 5, y: -1.5 }, categoryId: 'rc_varanda' }) });
  s.exec({ type: 'addAreaPlan', plan: plan() });
  return s;
}

const rowsOf = (s: ProjectStore, kind: string) => areaTableAllRows(s.project, 'pt').filter((r) => r.kind === kind);

describe('quadro de áreas por pavimento · área fechada, externas e área construída', () => {
  it('a área fechada é a face externa das paredes externas, sem o pátio interno', () => {
    const s = casaComVarandaEPatio();
    // 10,368 × 8,368 − 4,000 (pátio) = 82,759424 m²
    expect(floorFootprint(s.project, 'lv_0').closedArea).toBeCloseTo(82.759424, 4);
    expect(levelAreaSummary(s.project, { levelId: 'lv_0' }).closedArea).toBeCloseTo(82.759424, 4);
  });

  it('a varanda é externa e nasce em 0%: a área construída é a área fechada', () => {
    const s = casaComVarandaEPatio();
    const summary = levelAreaSummary(s.project, { levelId: 'lv_0' });
    expect(summary.externalArea).toBeCloseTo(0, 6);
    expect(summary.builtArea).toBeCloseTo(82.759424, 4);
    expect(rowsOf(s, 'closed')[0]!.area).toBeCloseTo(82.759424, 4);
    expect(rowsOf(s, 'external')[0]!.area).toBeCloseTo(0, 6);
    expect(rowsOf(s, 'built')[0]!.area).toBeCloseTo(82.759424, 4);
    expect(rowsOf(s, 'total')[0]!.area).toBeCloseTo(82.759424, 4);
  });

  it('o percentual da varanda pode ser ajustado por ambiente (50% entra na área construída)', () => {
    const s = casaComVarandaEPatio();
    s.exec({ type: 'updateElements', ids: ['varanda'], patch: { areaPercent: 50 } });
    const summary = levelAreaSummary(s.project, { levelId: 'lv_0' });
    expect(summary.closedArea).toBeCloseTo(82.759424, 4);
    expect(summary.externalArea).toBeCloseTo(8.45, 1);
    expect(summary.builtArea).toBeCloseTo(91.21, 1);
    expect(rowsOf(s, 'external')[0]!.area).toBeCloseTo(8.45, 1);
    expect(rowsOf(s, 'built')[0]!.area).toBeCloseTo(91.21, 1);
  });

  it('a categoria externa padrão nasce em 0% e uma interna em 100%', () => {
    const cats = roomCategories('pt');
    expect(cats.find((c) => c.id === 'rc_varanda')).toMatchObject({ external: true, areaPercent: 0 });
    expect(cats.find((c) => c.id === 'rc_garagem')).toMatchObject({ external: true, areaPercent: 0 });
    expect(cats.find((c) => c.id === 'rc_sala')).toMatchObject({ areaPercent: 100 });
  });
});
