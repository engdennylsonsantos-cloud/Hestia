import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeRoom, roomCategories, type Project, type Room } from './index.ts';
import { roomAreaPercent, roomIsExternal } from './areaPlan.ts';
import { roomIssues } from './validateRooms.ts';

const withRoom = (categoryId?: string): ProjectStore => {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: 'lv_0', name: 'Sala', number: '101', point: { x: 2, y: 2 }, ...(categoryId ? { categoryId } : {}) }) });
  return s;
};

describe('percentual de área construída do ambiente', () => {
  it('categoria interna vale 100% e categoria externa nasce em 0%', () => {
    const p = createEmptyProject();
    expect(roomAreaPercent(p, { categoryId: 'rc_sala' })).toBe(100);
    expect(roomAreaPercent(p, { categoryId: 'rc_varanda' })).toBe(0);
    expect(roomAreaPercent(p, { categoryId: 'rc_garagem' })).toBe(0);
    expect(roomIsExternal(p, { categoryId: 'rc_varanda' })).toBe(true);
    expect(roomIsExternal(p, { categoryId: 'rc_sala' })).toBe(false);
  });

  it('o ambiente sobrepõe o percentual da categoria', () => {
    const p = createEmptyProject();
    expect(roomAreaPercent(p, { categoryId: 'rc_varanda', areaPercent: 50 })).toBe(50);
  });

  it('projeto antigo sem o campo na categoria usa o padrão da categoria de fábrica', () => {
    // Projeto gravado antes do campo: a categoria `rc_varanda` existe, mas sem `areaPercent`/`external`.
    const p: Project = { ...createEmptyProject(), roomCategories: [{ id: 'rc_varanda', name: 'Varanda', color: '#e7f1e4' }] };
    expect(roomAreaPercent(p, { categoryId: 'rc_varanda' })).toBe(0);
    expect(roomIsExternal(p, { categoryId: 'rc_varanda' })).toBe(true);
  });

  it('categoria criada sem percentual vale 100% e não é externa', () => {
    const p: Project = { ...createEmptyProject(), roomCategories: [...roomCategories('pt'), { id: 'rc_nova', name: 'Nova', color: '#dbe7f3' }] };
    expect(roomAreaPercent(p, { categoryId: 'rc_nova' })).toBe(100);
    expect(roomIsExternal(p, { categoryId: 'rc_nova' })).toBe(false);
  });

  it('percentual fora de 0–100 gera aviso no ambiente', () => {
    const s = withRoom('rc_varanda');
    s.exec({ type: 'updateElements', ids: ['r1'], patch: { areaPercent: 120 } });
    const issue = roomIssues(s.project).find((i) => i.code === 'room-area-percent');
    expect(issue?.severity).toBe('error');
  });

  it('categoria recusa percentual fora de 0–100', () => {
    const s = withRoom();
    expect(() => s.exec({ type: 'upsertRoomCategory', category: { id: 'rc_x', name: 'X', color: '#dbe7f3', areaPercent: -1 } })).toThrow('entre 0 e 100');
    expect((s.project.roomCategories ?? []).some((c) => c.id === 'rc_x')).toBe(false);
  });

  it('a categoria externa mantém o percentual e a marcação ao ser editada', () => {
    const s = withRoom('rc_varanda');
    const current = (s.project.roomCategories ?? []).find((c) => c.id === 'rc_varanda')!;
    s.exec({ type: 'upsertRoomCategory', category: { ...current, areaPercent: 25 } });
    const saved = (s.project.roomCategories ?? []).find((c) => c.id === 'rc_varanda')!;
    expect(saved).toMatchObject({ external: true, areaPercent: 25 });
    expect(roomAreaPercent(s.project, { categoryId: 'rc_varanda' })).toBe(25);
  });
});

describe('ambiente com percentual próprio', () => {
  it('o campo opcional entra no JSON e volta', () => {
    const s = withRoom('rc_varanda');
    s.exec({ type: 'updateElements', ids: ['r1'], patch: { areaPercent: 40 } });
    const round = JSON.parse(JSON.stringify(s.project)) as Project;
    expect((round.elements.r1 as Room).areaPercent).toBe(40);
  });
});
