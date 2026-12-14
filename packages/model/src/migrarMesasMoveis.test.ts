import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { migrateProject } from './migrate.ts';
import { FAMILIA_GERADOR_MESA, FAMILIA_GERADOR_MESA_PEDESTAL } from './familia/biblioteca/geradoresMesa.ts';
import { destinoDaMesaAntiga } from './migrarMesasMoveis.ts';
import type { Component, Project } from './types.ts';

/* Projetos gravados antes da separação da mesa em famílias próprias continuam abrindo com o mesmo desenho. */

const comp = (id: string, typeId: string | null, values?: Component['values']): Component => ({
  id, kind: 'component', familyId: 'fam_gerador_mesa', typeId, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '', ...(values ? { values } : {}),
});

function abrir(componentes: Component[], comCopia = false): Project {
  const p = createEmptyProject();
  const elements = { ...p.elements, ...Object.fromEntries(componentes.map((c) => [c.id, c])) };
  const bruto = { ...p, elements, ...(comCopia ? { componentFamilies: { fam_gerador_mesa: FAMILIA_GERADOR_MESA } } : {}) };
  return migrateProject(JSON.parse(JSON.stringify(bruto)));
}

describe('migração das mesas separadas em famílias', () => {
  it('pedestal por tipo, por base e por posição central vão para a família de pedestal', () => {
    const p = abrir([
      comp('a', 'pedestal_pedra'), comp('b', null, { base: 'pedestalDuplo', L: 2400 }), comp('c', 'mesa6', { posicao: 'central' }), comp('d', 'mesa_central'),
    ]);
    for (const id of ['a', 'b', 'c', 'd']) expect((p.elements[id] as Component).familyId, id).toBe('fam_gerador_mesa_pedestal');
    expect((p.elements.a as Component).typeId).toBe('pedestal_pedra');
    expect((p.elements.b as Component).values).toMatchObject({ base: 'pedestalDuplo', L: 2400 });
    expect((p.elements.b as Component).typeId).toBe('mesa_jantar');
    // 'mesa6' (tipo da mesa comum) passa seus valores (L 2000, P 1000) para a instância e a posição central vira base pedestal.
    expect((p.elements.c as Component).values).toMatchObject({ L: 2000, P: 1000, base: 'pedestal' });
    expect((p.elements.c as Component).values).not.toHaveProperty('posicao');
  });
  it('mesa comum (saia, cavalete, metal, extensível) não muda', () => {
    const p = abrir([comp('e', 'mesa_jantar'), comp('f', null, { base: 'cavalete' }), comp('g', 'extensivel_borboleta')]);
    for (const id of ['e', 'f', 'g']) expect((p.elements[id] as Component).familyId).toBe('fam_gerador_mesa');
  });
  it('abas antigas viram a borboleta nova com a mesma largura aberta por lado', () => {
    const p = abrir([comp('h', 'extensivel_abas', { ext: 500, aberta: false })]);
    const c = p.elements.h as Component;
    expect(c.familyId).toBe('fam_gerador_mesa_abas');
    expect(c.values).toMatchObject({ aba: 250, aberta: false });
  });
  it('projeto com a cópia da família da mesa continua abrindo igual (a cópia leva todos os corpos antigos)', () => {
    const p = abrir([comp('i', 'pedestal_pedra')], true);
    expect((p.elements.i as Component).familyId).toBe('fam_gerador_mesa');
  });
  it('só valores que a família nova conhece são levados', () => {
    const d = destinoDaMesaAntiga('mesa6', { base: 'pedestal', pernas: 'torneadas' })!;
    const ids = new Set(FAMILIA_GERADOR_MESA_PEDESTAL.parametros.map((q) => q.id));
    for (const k of Object.keys(d.values ?? {})) expect(ids.has(k), k).toBe(true);
  });
});
