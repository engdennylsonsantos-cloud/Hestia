import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeRoom, makeWall, type Sheet } from '@hestia/model';
import { buildSheetDrawList } from './build.ts';
import { scheduleTablePartsOf, scheduleTableSizeMm } from './scheduleTables.ts';

/** Projeto mínimo com parede, porta, ambiente e material: alimenta esquadrias, ambientes, paredes e materiais. */
function projeto(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('Tabelas'));
  const pts = [
    { x: 0, y: 0 },
    { x: 0, y: 5 },
    { x: 4, y: 5 },
    { x: 4, y: 0 },
  ];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b, locationLine: 'finishInterior' }) });
  });
  s.exec({ type: 'addOpening', opening: { id: 'd1', kind: 'door', typeId: 'ot_p80', hostId: 'w0', offset: 1, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: 'lv_0', name: 'Sala', number: '101', point: { x: 2, y: 2.5 } }) });
  return s;
}

const sheet = (viewports: Sheet['viewports']): Sheet => ({
  id: 'sh1',
  number: 'A-101',
  name: 'Quadros',
  size: 'A3',
  orientation: 'landscape',
  margin: 10,
  titleBlock: { project: 'Teste', client: '', author: '', date: '15/12/2026', revision: '0' },
  viewports,
});

describe('quadros/quantitativos do programa na prancha (D-1)', () => {
  it('quadro de esquadrias, de ambientes e de materiais desenham título, linha e total na prancha', () => {
    const s = projeto();
    s.exec({
      type: 'addSheet',
      sheet: sheet([
        { id: 'v1', view: { kind: 'scheduleTable', table: 'openings' }, at: { x: 10, y: 150 }, size: { w: 210, h: 40 }, scale: 100 },
        { id: 'v2', view: { kind: 'scheduleTable', table: 'rooms' }, at: { x: 10, y: 90 }, size: { w: 200, h: 40 }, scale: 100 },
        { id: 'v3', view: { kind: 'scheduleTable', table: 'materials' }, at: { x: 10, y: 30 }, size: { w: 160, h: 40 }, scale: 100 },
      ]),
    });
    const list = buildSheetDrawList(s.project, 'sh1')!;
    const textos = list.groups.slice(0, 3).map((g) => g.texts.map((t) => t.text));
    expect(textos[0]).toContain('Quadro de esquadrias');
    expect(textos[0]).toContain('P-02');
    expect(textos[0]).toContain('Porta 80 x 210');
    expect(textos[0]).toContain('Total');
    expect(textos[1]).toContain('Quadro de ambientes');
    expect(textos[1]).toContain('Sala');
    expect(textos[1]).toContain('Total');
    // O quadro de materiais lista o volume por material das paredes (bloco/concreto/argamassa vêm do tipo padrão).
    expect(textos[2]).toContain('Quadro de materiais');
    expect(textos[2]!.some((t) => t.length > 0 && t !== 'Quadro de materiais' && t !== 'MATERIAL' && t !== 'VOLUME' && t !== 'Total')).toBe(true);
  });

  it('o tamanho do quadro acompanha as linhas e a largura própria, sem depender da escala', () => {
    const s = projeto();
    const a = scheduleTableSizeMm(s.project, { kind: 'scheduleTable', table: 'openings' }, 'pt');
    expect(a.w).toBe(210);
    // 1 linha + total = 2 linhas: 10 + 6 + 2 × 4,6 + 6 + 2 = 33,2 mm.
    expect(a.h).toBeCloseTo(33.2, 6);
    const b = scheduleTableSizeMm(s.project, { kind: 'scheduleTable', table: 'rooms' }, 'pt');
    expect(b.w).toBe(200);
    expect(b.h).toBeCloseTo(33.2, 6);
  });

  it('o título e o cabeçalho saem no idioma pedido', () => {
    const p = createEmptyProject('Vazio');
    const vp = { id: 'v1', view: { kind: 'scheduleTable' as const, table: 'openings' as const }, at: { x: 10, y: 10 }, size: { w: 210, h: 40 }, scale: 100 };
    const en = scheduleTablePartsOf(p, vp, vp.view, 'en').texts.map((t) => t.text);
    expect(en).toContain('Door and window schedule');
    expect(en).toContain('CODE');
    expect(en).toContain('Total');
  });
});
