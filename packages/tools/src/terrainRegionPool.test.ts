import { describe, expect, it } from 'vitest';
import { createEmptyProject, makePool, poolTypes, type Pool } from '@hestia/model';
import { elementoDeContornoSobPonto } from './terrainRegionPick.ts';

/* Plataforma "por elemento" reconhece a piscina: o terreno se ajusta a ela (contorno externo e fundo da caixa), sem muro de enchimento. */
const projeto = (over: Partial<Pool> = {}) => {
  const p = createEmptyProject('T');
  p.poolTypes = Object.fromEntries(poolTypes('pt').map((t) => [t.id, t]));
  p.elements.a = { ...makePool({ id: 'a', levelId: p.levels[0]!.id, typeId: 'pool_alvenaria', params: { center: { x: 0, y: 0 }, width: 4, length: 8 }, ...over }), order: 0 };
  return p;
};

describe('plataforma de terreno por piscina', () => {
  it('piscina enterrada: contorno externo e face inferior da caixa (-1,6)', () => {
    const p = projeto();
    const r = elementoDeContornoSobPonto(p, p.levels[0]!.id, { x: 0, y: 0 }, 0.01)!;
    expect(r.tipo).toBe('piscina');
    expect(r.faceInferior).toBeCloseTo(-1.6, 9);
    const xs = r.contorno.map((q) => q.x);
    expect(Math.min(...xs)).toBeCloseTo(-2, 9);
    expect(Math.max(...xs)).toBeCloseTo(2, 9);
  });
  it('piscina elevada: a plataforma sobe até a caixa (cota 0,4 com base 2)', () => {
    const p = projeto({ topOffset: 2 });
    expect(elementoDeContornoSobPonto(p, p.levels[0]!.id, { x: 0, y: 0 }, 0.01)!.faceInferior).toBeCloseTo(0.4, 9);
  });
  it('borda infinita: a pegada inclui a calha', () => {
    const p = projeto({ infiniteSides: ['far'] });
    const r = elementoDeContornoSobPonto(p, p.levels[0]!.id, { x: 0, y: 0 }, 0.01)!;
    expect(Math.max(...r.contorno.map((q) => q.y))).toBeCloseTo(4.5, 6);
  });
  it('fora da piscina não acha nada', () => {
    const p = projeto();
    expect(elementoDeContornoSobPonto(p, p.levels[0]!.id, { x: 30, y: 30 }, 0.01)).toBeNull();
  });
});
