import { describe, expect, it } from 'vitest';
import { computeSection } from './index.ts';
import { cenaEsquadria, comp, EX2 } from './openingCompositionCases.ts';
import type { Project } from '@hestia/model';

/**
 * Seção de composição com perfil de alumínio mas `frameMaterialId` preso na madeira: a vista precisa receber o material
 * EFETIVO do batente (o do perfil), como o 3D, além do tipo de vidro e da ferragem do tipo.
 */
const ELEVACAO = { a: { x: 0, y: -2 }, b: { x: 4, y: -2 }, depth: 4 };

describe('seção · material efetivo do batente na composição', () => {
  it('perfil de alumínio com frameMaterialId de madeira entrega mat_aluminio', () => {
    const c = cenaEsquadria('ot_p90', comp(EX2.layout, { frame: { ...EX2.frame, profile: { presetId: 'prf_alu_l25' } } }));
    const p: Project = { ...c.p, openingTypes: { ...c.p.openingTypes, ot_x: { ...c.t, frameMaterialId: 'mat_madeira' } } };
    const o = computeSection(p, ELEVACAO).openings[0]!;
    expect(o.frameMaterialId).toBe('mat_aluminio');
  });

  it('leva o tipo de vidro e a ferragem do tipo para a vista', () => {
    const c = cenaEsquadria('ot_p90', EX2);
    const p: Project = {
      ...c.p,
      openingTypes: { ...c.p.openingTypes, ot_x: { ...c.t, glassKind: 'smoke', hardwareMaterialId: 'mat_aco' } },
    };
    const o = computeSection(p, ELEVACAO).openings[0]!;
    expect(o.glassKind).toBe('smoke');
    expect(o.hardwareMaterialId).toBe('mat_aco');
  });
});
