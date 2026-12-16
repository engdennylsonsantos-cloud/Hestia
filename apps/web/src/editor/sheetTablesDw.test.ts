import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, emptyTitleBlock, makeRoom, makeWall, type Sheet } from '@hestia/model';
import { gruposDeVistas } from './sheetInsertSources.ts';
import { sheetsPdfOf } from './sheetActions.ts';
import { sheetDxf } from './dxfSheet.ts';

function projeto(): { s: ProjectStore; capa: string; quadros: string } {
  const s = new ProjectStore(createEmptyProject('Documentação'));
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
  const mk = (id: string, number: string, name: string, revision: string, viewports: Sheet['viewports']): Sheet => ({
    id,
    number,
    name,
    size: 'A3',
    orientation: 'landscape',
    margin: 10,
    titleBlock: { ...emptyTitleBlock(), project: 'Documentação', revision },
    viewports,
  });
  s.exec({
    type: 'addSheet',
    sheet: mk('capa', 'A-00', 'Capa', 'R0', [
      { id: 'vl', view: { kind: 'sheetList' }, at: { x: 20, y: 20 }, size: { w: 180, h: 60 }, scale: 100 },
    ]),
  });
  s.exec({
    type: 'addSheet',
    sheet: mk('quadros', 'A-01', 'Quadros', 'R1', [
      { id: 've', view: { kind: 'scheduleTable', table: 'openings' }, at: { x: 20, y: 160 }, size: { w: 210, h: 40 }, scale: 100 },
      { id: 'vm', view: { kind: 'scheduleTable', table: 'materials' }, at: { x: 20, y: 100 }, size: { w: 160, h: 40 }, scale: 100 },
    ]),
  });
  return { s, capa: 'capa', quadros: 'quadros' };
}

const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
};

describe('quadros e lista de desenhos na prancha: PDF/DXF e fontes (D-1/D-8)', () => {
  it('o mesmo desenho sai no PDF e no DXF da prancha', () => {
    const { s, quadros, capa } = projeto();
    const pdf = latin1(sheetsPdfOf(s.project, 'pt')!);
    expect(pdf).toContain('Quadro de esquadrias');
    expect(pdf).toContain('P-02');
    expect(pdf).toContain('Porta 80 x 210');
    expect(pdf).toContain('Lista de desenhos');
    expect(pdf).toContain('A-00');
    expect(pdf).toContain('Capa');
    expect(pdf).toContain('R1');

    const dxfQ = sheetDxf(s.project, quadros, { units: 'mm', lang: 'pt' });
    expect(dxfQ).toContain('Quadro de esquadrias');
    expect(dxfQ).toContain('P-02');
    expect(dxfQ).toContain('Quadro de materiais');
    const dxfC = sheetDxf(s.project, capa, { units: 'mm', lang: 'pt' });
    expect(dxfC).toContain('Lista de desenhos');
    expect(dxfC).toContain('A-01');
    expect(dxfC).toContain('Quadros');
  });

  it('as tabelas do programa e a lista de desenhos aparecem em "Inserir vistas"', () => {
    const { s } = projeto();
    const grupos = gruposDeVistas(s.project, 'pt');
    expect(grupos.map((g) => g.titulo)).toContain('Tabelas e quadros');
    const fontes = grupos.flatMap((g) => g.fontes);
    const tabelas = fontes.flatMap((f) => (f.view.kind === 'scheduleTable' ? [f.view.table] : []));
    expect(tabelas).toEqual(expect.arrayContaining(['openings', 'rooms', 'walls', 'materials']));
    expect(fontes.some((f) => f.view.kind === 'sheetList')).toBe(true);
  });
});
