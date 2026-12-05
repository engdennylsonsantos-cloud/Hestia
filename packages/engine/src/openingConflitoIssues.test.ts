import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeWall, type Opening } from '@hestia/model';
import { openingConflitoIssues } from './openingConflitoIssues.ts';

function cena(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 } }) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w_frente', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0.5 }, b: { x: 6, y: 0.5 } }) });
  const o: Opening = { id: 'o1', kind: 'door', typeId: 'ot_p90', hostId: 'w1', offset: 3, flipHand: false, flipFacing: false, sillOverride: null, mark: '' };
  s.exec({ type: 'addOpening', opening: o });
  return s;
}

describe('openingConflitoIssues', () => {
  it('vira aviso de projeto (sem erro) com o código do tipo e os elementos envolvidos', () => {
    const s = cena();
    const pt = openingConflitoIssues(s.project, 'pt').filter((i) => i.elementId === 'o1');
    const giro = pt.find((i) => i.code === 'conflito-giro-bate-parede');
    expect(giro).toBeDefined();
    expect(giro!.severity).toBe('warning');
    expect(giro!.message).toContain('bate na parede "w_frente"');
    expect(giro!.ids).toEqual(['o1', 'w_frente']);
  });

  it('mensagem em inglês', () => {
    const s = cena();
    const en = openingConflitoIssues(s.project, 'en').find((i) => i.code === 'conflito-giro-bate-parede');
    expect(en?.message).toContain('hits wall "w_frente"');
  });
});
