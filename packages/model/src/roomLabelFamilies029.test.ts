import { describe, expect, it } from 'vitest';
import {
  ProjectStore,
  ROOM_LABEL_FAMILY_AUTO,
  createEmptyProject,
  defaultRoomLabelFamilyIdOf,
  makeRoom,
  roomLabelDefaultSizesFor,
  roomLabelFamiliesOf,
  roomLabelFamilyFor,
  roomLabelSizesFor,
  type Room,
} from './index.ts';

describe('famílias do rótulo de ambiente (D-4)', () => {
  it('padrão automático é legível por escala: 2,5/2,0 mm em 1:50 e 1,6/1,3 mm em 1:100', () => {
    expect(roomLabelDefaultSizesFor(50)).toEqual({ nameMm: 2.5, infoMm: 2.0 });
    expect(roomLabelDefaultSizesFor(100)).toEqual({ nameMm: 1.6, infoMm: 1.3 });
    expect(roomLabelDefaultSizesFor(25)).toEqual({ nameMm: 3.5, infoMm: 2.8 });
    const auto = roomLabelFamilyFor(undefined);
    expect(auto.id).toBe(ROOM_LABEL_FAMILY_AUTO);
    expect(roomLabelSizesFor(auto, 50)).toEqual({ nameMm: 2.5, infoMm: 2.0 });
  });

  it('uma família com alturas próprias vale em qualquer escala', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'upsertRoomLabelFamily', family: { id: 'roomlab_x', name: 'X', nameMm: 4, infoMm: 3.2 } });
    s.exec({ type: 'setDefaultRoomLabelFamily', id: 'roomlab_x' });
    expect(defaultRoomLabelFamilyIdOf(s.project.settings)).toBe('roomlab_x');
    expect(roomLabelSizesFor(roomLabelFamilyFor(s.project.settings), 100)).toEqual({ nameMm: 4, infoMm: 3.2 });
    expect(roomLabelSizesFor(roomLabelFamilyFor(s.project.settings), 50)).toEqual({ nameMm: 4, infoMm: 3.2 });
  });

  it('o ambiente escolhe a família pelo comando setRoomLabel, com desfazer', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: 'lv_0', name: 'Sala', number: '101', point: { x: 1, y: 1 } }) });
    s.exec({ type: 'upsertRoomLabelFamily', family: { id: 'roomlab_x', name: 'X', nameMm: 3 } });
    s.exec({ type: 'setRoomLabel', id: 'r1', position: null, familyId: 'roomlab_x' });
    expect((s.project.elements.r1 as Room).labelFamilyId).toBe('roomlab_x');
    s.undo();
    expect((s.project.elements.r1 as Room).labelFamilyId).toBeUndefined();
  });

  it('recusa nome repetido, altura fora da faixa e família inexistente; remover nunca deixa a lista vazia', () => {
    const s = new ProjectStore(createEmptyProject());
    expect(() => s.exec({ type: 'upsertRoomLabelFamily', family: { id: 'a', name: 'Repetida' } })).not.toThrow();
    expect(() => s.exec({ type: 'upsertRoomLabelFamily', family: { id: 'b', name: 'Repetida' } })).toThrow('Já existe');
    expect(() => s.exec({ type: 'upsertRoomLabelFamily', family: { id: 'c', name: 'C', nameMm: 99 } })).toThrow('entre');
    expect(() => s.exec({ type: 'setDefaultRoomLabelFamily', id: 'nao_existe' })).toThrow('não existe');
    const total = roomLabelFamiliesOf(s.project.settings).length;
    s.exec({ type: 'removeRoomLabelFamily', id: 'a' });
    expect(roomLabelFamiliesOf(s.project.settings)).toHaveLength(total - 1);
    for (const f of roomLabelFamiliesOf(s.project.settings)) s.exec({ type: 'removeRoomLabelFamily', id: f.id });
    expect(roomLabelFamiliesOf(s.project.settings).length).toBeGreaterThan(0);
  });
});
