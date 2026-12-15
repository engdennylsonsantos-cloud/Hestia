import { createEmptyProject } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { comprimentosDosCircuitos } from './comprimentosMemo.ts';

describe('memo dos comprimentos do painel Circuitos', () => {
  it('devolve o mesmo mapa para o mesmo projeto, mesmo com lista de circuitos nova, e recalcula em outro projeto', () => {
    const p = createEmptyProject('t');
    const a = comprimentosDosCircuitos(p, [{ id: 'cir_1', pontos: [] }]);
    const b = comprimentosDosCircuitos(p, [{ id: 'cir_1', pontos: [] }]);
    expect(b).toBe(a);
    expect(a).toEqual({ cir_1: null });
    const outro = { ...p };
    expect(comprimentosDosCircuitos(outro, [{ id: 'cir_1', pontos: [] }])).not.toBe(a);
  });
});
