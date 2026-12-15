import { describe, expect, it } from 'vitest';
import { DEFAULT_OPENING_TYPES, createEmptyProject, openingFamilies, openingFamilyList, openingFamilyOf, openingLeaves, openingTypeIssue, validateProject, type OpeningType } from './index.ts';

const base = DEFAULT_OPENING_TYPES.find((t) => t.id === 'ot_pd120')!;
const camarao6: OpeningType = {
  ...base,
  id: 'ot_camarao6_teste',
  name: 'Porta camarão 6 folhas 240 x 210',
  width: 2.4,
  leaves: 6,
};

describe('camarão de 6 folhas: família e validação do tipo', () => {
  it('a família door_bifold oferece [2, 4, 6] e nenhuma outra família muda', () => {
    expect(openingFamilyList('pt').find((f) => f.id === 'door_bifold')!.leaves).toEqual([2, 4, 6]);
    expect(openingFamilies('door', 'pt').map((f) => [f.id, [...f.leaves]])).toEqual([
      ['door_swing', [1]],
      ['door_double', [2]],
      ['door_sliding', [2, 1, 3, 4, 6]],
      ['door_pivot', [1]],
      ['door_dblact', [1, 2]],
      ['door_pocket', [1]],
      ['door_bifold', [2, 4, 6]],
      ['door_accordion', [1]],
      ['door_garage', [1]],
      ['door_void', [0]],
    ]);
    expect(openingFamilies('window', 'pt').find((f) => f.id === 'window_sliding')!.leaves).toEqual([2, 3, 4]);
  });

  it('6 folhas caem na família door_bifold e passam na regra do tipo', () => {
    expect(openingFamilyOf(camarao6)?.id).toBe('door_bifold');
    expect(openingLeaves(camarao6)).toContain(6);
    expect(openingTypeIssue(camarao6)).toBeNull();
  });

  it('valores fora da lista continuam recusados (5 e 8 folhas)', () => {
    expect(openingTypeIssue({ ...camarao6, leaves: 5 as OpeningType['leaves'] })).not.toBeNull();
    expect(openingTypeIssue({ ...camarao6, leaves: 8 as OpeningType['leaves'] })).not.toBeNull();
    expect(openingFamilyOf({ kind: 'door', plan: 'bifold', leaves: 5 as OpeningType['leaves'] })).toBeNull();
  });

  it('o projeto com a camarão de 6 folhas não ganha aviso de validação', () => {
    const p = createEmptyProject();
    p.openingTypes[camarao6.id] = camarao6;
    expect(validateProject(p).filter((x) => x.elementId === camarao6.id)).toEqual([]);
  });

  it('tipos antigos não mudam: o dobrável de 2 folhas continua com [2] na família e 2 folhas no tipo', () => {
    expect(base.leaves).toBe(2);
    expect(openingLeaves(base)).toContain(2);
    expect(openingTypeIssue(base)).toBeNull();
  });
});
