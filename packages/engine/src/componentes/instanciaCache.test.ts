import { createEmptyProject, FAMILIA_ARMARIO, type Component, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { malhaDoComponente, resolverComponente } from './instancia.ts';

/** Projeto mínimo com a família de armário (os casos de instância não dependem de tipos de parede). */
const projeto = (): Project => {
  const base = createEmptyProject('cache de malha');
  return { ...base, componentFamilies: { [FAMILIA_ARMARIO.id]: FAMILIA_ARMARIO } };
};

const componente = (p: Project, extra: Partial<Component> = {}): Component => ({
  id: 'c1',
  kind: 'component',
  familyId: FAMILIA_ARMARIO.id,
  typeId: 'A80',
  levelId: p.levels[0]!.id,
  order: 1,
  x: 1,
  y: 2,
  z: 0,
  rotation: 0,
  mirrored: false,
  mark: '',
  ...extra,
});

/**
 * Cache de geometria por família/tipo e por instância (ver `malhaDoComponente`): a casa colada inteira, o pavimento
 * duplicado e a remontagem de um nível repetem a mesma resolução; só o que mudou é retesselado/retransformado. O teste
 * não mede relógio: conta pelo reaproveitamento do objeto e confere que a posição no mundo continua correta.
 */
describe('malhaDoComponente: cache por família/tipo e por instância', () => {
  it('a mesma instância e a mesma resolução devolvem a mesma malha (nada de retesselar)', () => {
    const p = projeto();
    const c = componente(p);
    const res = resolverComponente(p, c);
    const primeira = malhaDoComponente(p, c, res);
    expect(malhaDoComponente(p, c, res)).toBe(primeira);
  });

  it('outra instância da mesma família/tipo não invalida a primeira, e a cópia deslocada sai no lugar certo', () => {
    const p = projeto();
    const c = componente(p);
    const res = resolverComponente(p, c);
    const primeira = malhaDoComponente(p, c, res);
    const copia = componente(p, { id: 'c2', x: c.x + 2 });
    const segunda = malhaDoComponente(p, copia, resolverComponente(p, copia));
    expect(segunda).not.toBe(primeira);
    expect(segunda.solidas.positions).toHaveLength(primeira.solidas.positions.length);
    expect(segunda.solidas.indices).toEqual(primeira.solidas.indices);
    expect(segunda.solidas.positions[0]).toBeCloseTo(primeira.solidas.positions[0]! + 2, 9);
    expect(segunda.solidas.positions[1]).toBeCloseTo(primeira.solidas.positions[1]!, 9);
    // O cache da primeira continua válido depois de montar a cópia.
    expect(malhaDoComponente(p, c, res)).toBe(primeira);
  });

  it('mudar a cota do nível refaz a malha no mundo (o cache é por instância e cota)', () => {
    const p = projeto();
    const c = componente(p);
    const res = resolverComponente(p, c);
    const antes = malhaDoComponente(p, c, res);
    const elevado: Project = { ...p, levels: p.levels.map((l) => ({ ...l, elevation: l.elevation + 1 })) };
    const depois = malhaDoComponente(elevado, c, res);
    expect(depois).not.toBe(antes);
    expect(depois.solidas.positions[2]).toBeCloseTo(antes.solidas.positions[2]! + 1, 9);
  });

  it('família editada (resolução nova) não reaproveita a malha antiga', () => {
    const p = projeto();
    const c = componente(p);
    const res = resolverComponente(p, c);
    const antes = malhaDoComponente(p, c, res);
    const semTampo = { ...FAMILIA_ARMARIO, pecas: FAMILIA_ARMARIO.pecas.filter((x) => x.id !== 'tampo') };
    const editado: Project = { ...p, componentFamilies: { [FAMILIA_ARMARIO.id]: semTampo } };
    const novaRes = resolverComponente(editado, c);
    const depois = malhaDoComponente(editado, c, novaRes);
    expect(depois).not.toBe(antes);
    expect(depois.solidas.positions.length).toBeLessThan(antes.solidas.positions.length);
  });
});
