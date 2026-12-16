import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, emptyTitleBlock, makeRoom, makeWall, type Project, type Sheet, type SheetViewport } from '@hestia/model';
import { buildSheetDrawList } from './build.ts';
import { planPartsOf } from './viewports.ts';

const VP = (scale = 100): SheetViewport => ({
  id: 'v1',
  view: { kind: 'plan', levelId: 'lv_0' },
  at: { x: 20, y: 20 },
  size: { w: 200, h: 150 },
  scale,
});

const sheet = (viewports: SheetViewport[]): Sheet => ({
  id: 'sh1',
  number: 'A-101',
  name: 'Planta',
  size: 'A3',
  orientation: 'landscape',
  margin: 10,
  titleBlock: { ...emptyTitleBlock(), project: 'Casa', client: 'Cliente', author: 'Autor', date: '2026-12-15', revision: 'R0' },
  viewports,
});

/** Quatro paredes 6 × 4 m e um ambiente no centro, com os campos pedidos. */
function sala(labelFields: Array<'name' | 'area'> = ['name', 'area'], familyId?: string): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  const c = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }];
  c.forEach((a, i) => s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: c[(i + 1) % 4]! }) }));
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: 'lv_0', name: 'Sala', number: '101', point: { x: 3, y: 2 }, labelFields }) });
  if (familyId) s.exec({ type: 'setRoomLabel', id: 'r1', position: null, familyId });
  return s;
}

const textos = (p: Project, scale = 100) => planPartsOf(p, 'lv_0', VP(scale), 'pt').texts;

describe('D-2: rótulo de ambiente com dois campos na prancha/PDF', () => {
  it('o desvio em mm de papel não vira 264 mm: nome acima do ponto e área abaixo, no lugar da planta', () => {
    const p = sala().project;
    const ts = textos(p, 100);
    const nome = ts.find((t) => t.text === 'Sala')!;
    const area = ts.find((t) => /m²/.test(t.text))!;
    // Vista 200 × 150 mm, âncora no centro (120, 95); nome 1,6 mm + folga 0,4 → 1,0 mm acima; área 1,3 + 0,4 → 0,85 abaixo.
    expect(nome.at.x).toBeCloseTo(120, 9);
    expect(area.at.x).toBeCloseTo(120, 9);
    expect(nome.at.y).toBeCloseTo(96, 9);
    expect(area.at.y).toBeCloseTo(94.15, 9);
    // O defeito antigo punha o nome ~264 mm acima (27 cm).
    expect(Math.abs(nome.at.y - 96)).toBeLessThan(1);
  });

  it('a prancha completa sai com o mesmo rótulo no lugar (fonte e posição iguais à vista)', () => {
    const s = sala();
    s.exec({ type: 'addSheet', sheet: sheet([VP(100)]) });
    const list = buildSheetDrawList(s.project, 'sh1')!;
    const texts = list.groups.flatMap((g) => g.texts);
    const nome = texts.find((t) => t.text === 'Sala')!;
    const area = texts.find((t) => /m²/.test(t.text))!;
    expect(nome.sizeMm).toBeCloseTo(1.6, 9);
    expect(area.sizeMm).toBeCloseTo(1.3, 9);
    expect(nome.at.x).toBeCloseTo(120, 9);
    expect(nome.at.y).toBeCloseTo(96, 9);
    expect(area.at.y).toBeCloseTo(94.15, 9);
  });
});

describe('D-4: tamanho do rótulo de ambiente configurável, padrão legível por escala', () => {
  it('em 1:50 o padrão automático sobe para 2,5 / 2,0 mm e o deslocamento acompanha', () => {
    const ts = textos(sala().project, 50);
    const nome = ts.find((t) => t.text === 'Sala')!;
    const area = ts.find((t) => /m²/.test(t.text))!;
    expect(nome.sizeMm).toBeCloseTo(2.5, 9);
    expect(area.sizeMm).toBeCloseTo(2.0, 9);
    expect(nome.at.y).toBeCloseTo(95 + (2.5 + 0.4) / 2, 9);
    expect(area.at.y).toBeCloseTo(95 - (2.0 + 0.4) / 2, 9);
  });

  it('uma família de rótulo escolhida no ambiente muda o corpo em qualquer escala', () => {
    const s = sala();
    s.exec({ type: 'upsertRoomLabelFamily', family: { id: 'roomlab_grande', name: 'Grande 4 mm', nameMm: 4, infoMm: 3.2 } });
    s.exec({ type: 'setRoomLabel', id: 'r1', position: null, familyId: 'roomlab_grande' });
    const ts = textos(s.project, 100);
    const nome = ts.find((t) => t.text === 'Sala')!;
    const area = ts.find((t) => /m²/.test(t.text))!;
    expect(nome.sizeMm).toBeCloseTo(4, 9);
    expect(area.sizeMm).toBeCloseTo(3.2, 9);
    expect(nome.at.y).toBeCloseTo(95 + (4 + 0.4) / 2, 9);
    expect(area.at.y).toBeCloseTo(95 - (3.2 + 0.4) / 2, 9);
  });
});

describe('D-5: contorno da etiqueta de esquadria na prancha', () => {
  it('família em círculo com fundo desenha o círculo além do texto (contorno fechado e preenchimento do papel)', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
    s.exec({ type: 'upsertTagFamily', family: { id: 'tagfam_esq', name: 'Tipo de esquadria', format: '{type}', shape: 'circle', textMm: 2.2, fill: true } });
    s.exec({ type: 'addTag', levelId: 'lv_0', item: { id: 't1', hostId: 'w1', at: { x: 2, y: 0 }, property: 'type', familyId: 'tagfam_esq', orientation: 'horizontal', leader: false } });
    s.exec({ type: 'addSheet', sheet: sheet([VP(100)]) });
    const list = buildSheetDrawList(s.project, 'sh1')!;
    const vp = list.groups[0]!;
    // O círculo é uma polilinha fechada de 32 pontos, mais o preenchimento do fundo opaco.
    const circulos = vp.paths.filter((path) => path.closed && path.pts.length === 32);
    expect(circulos).toHaveLength(1);
    expect(circulos[0]!.widthMm).toBeGreaterThan(0);
    const fundos = vp.fills.filter((f) => f.polygons.some((poly) => poly.some((ring) => ring.length === 32)));
    expect(fundos).toHaveLength(1);
    expect(vp.texts.some((t) => t.text.length > 0)).toBe(true);
  });
});
