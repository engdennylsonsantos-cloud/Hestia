import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, emptyTitleBlock, makePlanView, type Sheet, type SpotFamily } from '@hestia/model';
import { buildSheetDrawList } from '@hestia/render';
import { exportSheetsPdf } from '@hestia/io';
import { planDxf } from './dxfExport.ts';

const textOf = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
};

const spotSemUnidade = (): SpotFamily => ({
  id: 'sf_sem',
  name: 'Elevação sem unidade',
  kind: 'elevation',
  planSymbol: 'target-bw',
  sectionSymbol: 'triangle-bw',
  symbolMm: 3.6,
  textMm: 2.2,
  base: 'project',
  prefix: '',
  precision: 2,
  unit: 'project',
  showLeader: false,
  showUnit: false,
});

function storeComPrancha(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'setDimensionStyle', patch: { showUnit: false } });
  s.exec({ type: 'addDimension', levelId: 'lv_0', dimension: { id: 'd1', a: { x: 0, y: 0 }, b: { x: 3.25, y: 0 }, offset: 1 } });
  s.exec({ type: 'upsertSpotFamily', family: spotSemUnidade() });
  s.exec({ type: 'addSpot', levelId: 'lv_0', item: { id: 'sp1', kind: 'elevation', target: { x: 0, y: 0 }, at: { x: 5, y: 5 }, z: 3, familyId: 'sf_sem' } });
  const sheet: Sheet = {
    id: 'sh1',
    number: 'A-101',
    name: 'Planta',
    size: 'A3',
    orientation: 'landscape',
    margin: 10,
    titleBlock: { ...emptyTitleBlock(), project: 'Casa', date: '2026-12-14', revision: '0' },
    viewports: [{ id: 'v1', view: { kind: 'plan', levelId: 'lv_0' }, at: { x: 20, y: 20 }, size: { w: 200, h: 150 }, scale: 100 }],
  };
  s.exec({ type: 'addSheet', sheet });
  return s;
}

describe('prancha, PDF e DXF com a unidade oculta', () => {
  it('a prancha e o PDF usam o valor sem unidade da cota e da cota de nível', () => {
    const s = storeComPrancha();
    const list = buildSheetDrawList(s.project, 'sh1')!;
    const texts = list.groups.flatMap((g) => g.texts.map((t) => t.text));
    expect(texts).toContain('3,25');
    expect(texts).not.toContain('3,25 m');
    expect(texts.some((x) => x.includes('+3,00'))).toBe(true);
    expect(texts.some((x) => x.includes('+3,00 m'))).toBe(false);
    const pdf = textOf(exportSheetsPdf([list], 'Casa'));
    expect(pdf).toContain('(3,25) Tj');
    expect(pdf).not.toContain('(3,25 m) Tj');
    expect(pdf).toContain('(+3,00) Tj');
    expect(pdf).not.toContain('(+3,00 m) Tj');
  });

  it('o DXF da planta de disciplina respeita o showUnit da família de cota de ponto', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv1', levelId: 'lv_0', name: 'Estrutura', discipline: 'estrutura' }) });
    s.exec({ type: 'upsertSpotFamily', family: spotSemUnidade() });
    s.exec({ type: 'addSpot', levelId: 'lv_0', planId: 'pv1', item: { id: 'sp1', kind: 'elevation', target: { x: 2, y: 2 }, at: { x: 2, y: 2 }, z: 3, familyId: 'sf_sem' } });
    const dxf = planDxf(s.project, 'lv_0', true, undefined, 'pt', 'pv1');
    expect(dxf).toContain('+3,00');
    expect(dxf).not.toContain('+3,00 m');
  });
});
