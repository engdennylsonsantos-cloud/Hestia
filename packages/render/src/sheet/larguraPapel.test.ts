import { describe, expect, it } from 'vitest';
import { LIGHT } from '../plan/types.ts';
import type { PlanDrawList } from '../plan/types.ts';
import { partsOf } from './convert.ts';

describe('prancha: espessura de traço com peso de papel', () => {
  it('traço com widthPx fixo em 1 sai com o peso de papel, não com 0,001 mm (viga, issue #70)', () => {
    const list = {
      fills: [],
      labels: [],
      strokes: [{ pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }], closed: false, widthPx: 1, papel: { mm: 0.18, escala: 100 }, color: '#000000', alpha: 1 }],
    } as unknown as PlanDrawList;
    const parts = partsOf(list, (q) => q, LIGHT);
    expect(parts.paths[0]!.widthMm).toBeCloseTo(0.18, 9);
  });
});
