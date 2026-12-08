import { describe, expect, it } from 'vitest';
import { ProjectStore, buildTemplate, wallTypeUsage, type Id, type Project } from '@hestia/model';
import { countInstancesOfType, instancesOfType, usesType, type TypeKind } from './typeActions.ts';

/** O índice do navegador (uma passada por projeto) tem de dar o mesmo que a definição `usesType` (uma varredura por tipo). */
const ESPECIES: TypeKind[] = ['wall', 'door', 'window', 'floor', 'slab', 'ceiling', 'roof', 'stair', 'ramp', 'column', 'beam', 'footing'];

function tiposDe(p: Project): Id[] {
  return [...Object.keys(p.wallTypes), ...Object.keys(p.openingTypes), ...Object.keys(p.floorTypes), ...Object.keys(p.slabTypes), ...Object.keys(p.ceilingTypes), ...Object.keys(p.roofTypes), ...Object.keys(p.stairTypes), ...Object.keys(p.rampTypes)];
}

describe('índice de uso dos tipos', () => {
  it('dá, para toda espécie e tipo, os mesmos ids (e a mesma ordem) que a varredura direta', () => {
    for (const modelo of ['house2'] as const) {
      const p = new ProjectStore(buildTemplate(modelo)).project;
      for (const kind of ESPECIES) {
        for (const typeId of tiposDe(p)) {
          const direto = Object.values(p.elements).filter((e) => usesType(e, kind, typeId)).map((e) => e.id);
          expect(instancesOfType(p, kind, typeId)).toEqual(direto);
          expect(countInstancesOfType(p, kind, typeId)).toBe(direto.length);
        }
      }
    }
  });

  it('a lista devolvida é cópia: alterá-la não muda o índice', () => {
    const p = new ProjectStore(buildTemplate('house2')).project;
    const a = instancesOfType(p, 'wall', 'wt_ext19');
    a.length = 0;
    expect(instancesOfType(p, 'wall', 'wt_ext19').length).toBeGreaterThan(0);
  });

  it('wallTypeUsage conta as paredes do tipo, como antes', () => {
    const p = new ProjectStore(buildTemplate('house2')).project;
    for (const id of Object.keys(p.wallTypes)) {
      expect(wallTypeUsage(p, id)).toBe(Object.values(p.elements).filter((e) => e.kind === 'wall' && (e as { typeId: Id }).typeId === id).length);
    }
  });
});
