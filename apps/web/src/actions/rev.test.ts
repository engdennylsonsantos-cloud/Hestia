import { describe, expect, it } from 'vitest';
import { ActionError } from '@hestia/action-api';
import { RevisionHost, touchedFromCommands } from './rev.ts';

function fonte() {
  return { version: 1 };
}

describe('revisão e ids tocados', () => {
  it('lê o contador do host e nunca volta (monotônico)', () => {
    const s = fonte();
    const rev = new RevisionHost(s);
    expect(rev.rev()).toBe(1);
    s.version = 4;
    expect(rev.rev()).toBe(4);
    s.version = 2;
    expect(rev.rev()).toBe(4);
  });

  it('check recusa revisão vencida com conflict e a revisão atual', () => {
    const s = fonte();
    const rev = new RevisionHost(s);
    expect(rev.check(1)).toBe(1);
    s.version = 2;
    let erro: unknown = null;
    try {
      rev.check(1);
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ActionError);
    expect(erro).toMatchObject({ code: 'conflict', details: { rev: 2 } });
  });

  it('touched é por lote: begin zera, touch não repete e end devolve a lista', () => {
    const rev = new RevisionHost(fonte());
    rev.begin();
    rev.touch(['w1', 'w1', 'lv_0']);
    rev.touch('w2');
    expect(rev.touched()).toEqual(['w1', 'lv_0', 'w2']);
    expect(rev.end()).toEqual(['w1', 'lv_0', 'w2']);
    rev.begin();
    expect(rev.touched()).toEqual([]);
  });

  it('extrai ids de comandos de elemento, nível, tipo, ids e idMap', () => {
    const ids = touchedFromCommands([
      { type: 'addWall', wall: { id: 'w1' } },
      { type: 'upsertLevel', level: { id: 'lv_9' } },
      { type: 'updateElements', ids: ['w2', 'w3'], patch: { mark: 'x' } },
      { type: 'transform', ids: ['w4'], copy: { idMap: { w4: 'w5' } } },
      { type: 'deleteElements', ids: [] },
      null,
      'texto',
    ]);
    expect(ids).toEqual(['w1', 'lv_9', 'w2', 'w3', 'w4', 'w5']);
  });

  it('beginBatch confere a revisão e já acumula os ids do lote', () => {
    const s = fonte();
    const rev = new RevisionHost(s);
    const ids = rev.beginBatch(1, [{ type: 'addWall', wall: { id: 'w1' } }]);
    expect(ids).toEqual(['w1']);
    expect(() => rev.beginBatch(0, [])).toThrow(ActionError);
  });
});
