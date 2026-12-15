/**
 * Contrato do pendente cúpula na cena exportada: emissor visível e feixe concentrado para baixo.
 */

import { describe, expect, it } from 'vitest';
import { createEmptyProject, familiaDaBiblioteca, type Component, type Project } from '@hestia/model';
import { luzesDaCena } from './luzesDaCena.ts';

function projetoComPendente(values?: Component['values']): Project {
  const base = createEmptyProject('pendente');
  const fam = familiaDaBiblioteca('fam_luz_pendente')!;
  const levelId = Object.keys(base.levels)[0] ?? 'lv_0';
  const pendente: Component = {
    id: 'p1',
    kind: 'component',
    familyId: 'fam_luz_pendente',
    typeId: null,
    levelId,
    order: 1,
    x: 2.0,
    y: 3.0,
    z: 2.4,
    rotation: 0,
    mirrored: false,
    mark: 'p1',
    values,
  };
  base.componentFamilies = { fam_luz_pendente: fam };
  base.elements[pendente.id] = pendente;
  return base;
}

describe('luzesDaCena — pendente cúpula', () => {
  it('converte pendente padrão para spot para baixo com lâmpada visível de 2700 K', () => {
    const lights = luzesDaCena(projetoComPendente());
    expect(lights).toHaveLength(1);
    const l = lights[0]!;
    expect(l.kind).toBe('spot');
    expect(l.direction).toEqual({ x: 0, y: 0, z: -1 });
    expect(l.innerConeDeg).toBe(30);
    expect(l.outerConeDeg).toBe(88);
    expect(l.intensity).toBeGreaterThan(180);
    expect(l.intensity).toBeLessThan(350);
    expect(l.visibleLamp).toBe(true);
    expect(l.lampRadius).toBeCloseTo(0.04, 4);
    expect(l.diffuserColor).toBe(l.color);
  });

  it('preserva sobrescrita explícita de luz.tipo na instância do pendente', () => {
    const lights = luzesDaCena(projetoComPendente({ 'luz.tipo': 'pontual' }));
    expect(lights).toHaveLength(1);
    expect(lights[0]!.kind).toBe('point');
    expect(lights[0]!.visibleLamp).toBe(true);
  });
});
