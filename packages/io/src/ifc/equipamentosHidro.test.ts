import { describe, expect, it } from 'vitest';
import { BIBLIOTECA_MEP, createEmptyProject, type Component, type Familia, type Project } from '@hestia/model';
import { exportIfc } from './ifcExport.ts';
import type { IfcGeometry } from './ifcTypes.ts';

/*
 * Ficha M43: exportação IFC da bomba, do hidrômetro e do aquecedor a gás. A classe vem de `Familia.ifc.classe`; aqui cada
 * família da biblioteca MEP é exportada por um componente mínimo e a classe aparece uma única vez no STEP.
 */

const TS = '2026-01-01T00:00:00';
const EMPTY: IfcGeometry = { walls: [], openings: [], floors: [], slabs: [], roofs: [], stairs: [] };

const CLASSES: ReadonlyArray<readonly [string, string]> = [
  ['fam_bomba_centrifuga', 'IFCPUMP'],
  ['fam_hidrometro', 'IFCFLOWMETER'],
  ['fam_aquecedor_gas_passagem', 'IFCBOILER'],
];

const count = (text: string, type: string): number => (text.match(new RegExp(`=${type}\\(`, 'g')) ?? []).length;

/** Família da biblioteca MEP pelo id. */
function familiaMep(id: string): Familia {
  const f = BIBLIOTECA_MEP.find((x) => x.id === id);
  if (!f) throw new Error(`Família ${id} não está na biblioteca MEP.`);
  return structuredClone(f);
}

/** Instância de família MEP no nível `lv_0`, com o tipo padrão da família. */
function instanciaMep(id: string, familyId: string): Component {
  return { id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 1, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id };
}

/** Projeto com a família dada (biblioteca do projeto) e a instância. */
function projetoCom(familia: Familia, componente: Component): Project {
  const p = createEmptyProject('Equipamentos hidráulicos');
  p.componentFamilies = { [familia.id]: familia };
  p.elements[componente.id] = componente;
  return p;
}

describe('exportIfc: equipamentos hidráulicos (ficha M43)', () => {
  for (const [id, classe] of CLASSES) {
    it(`${id}: sai como ${classe}, uma vez, e não como IFCFURNITURE`, () => {
      const familia = familiaMep(id);
      const text = exportIfc(projetoCom(familia, instanciaMep(id, id)), EMPTY, { timestamp: TS });
      expect(text).toContain(`=${classe}(`);
      expect(count(text, classe)).toBe(1);
      expect(count(text, 'IFCFURNITURE')).toBe(0);
    });
  }
});
