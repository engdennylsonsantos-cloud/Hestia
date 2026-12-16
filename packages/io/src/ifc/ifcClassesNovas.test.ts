import { describe, expect, it } from 'vitest';
import { createEmptyProject, FAMILIA_ARMARIO, type ClasseIfc, type Component, type Familia, type Project } from '@hestia/model';
import { exportIfc } from './ifcExport.ts';
import type { IfcGeometry } from './ifcTypes.ts';

/*
 * Ficha M02: as famílias novas MEP declaram a classe IFC certa em `Familia.ifc.classe`. Aqui cada uma das doze classes
 * novas é exportada por um componente mínimo e aparece uma única vez no STEP.
 */

const TS = '2026-01-01T00:00:00';
const EMPTY: IfcGeometry = { walls: [], openings: [], floors: [], slabs: [], roofs: [], stairs: [] };

const CLASSES_NOVAS: ClasseIfc[] = [
  'IFCPUMP',
  'IFCFLOWMETER',
  'IFCBOILER',
  'IFCVALVE',
  'IFCFIRESUPPRESSIONTERMINAL',
  'IFCALARM',
  'IFCSENSOR',
  'IFCWASTETERMINAL',
  'IFCSTACKTERMINAL',
  'IFCJUNCTIONBOX',
  'IFCELECTRICDISTRIBUTIONBOARD',
  'IFCPROTECTIVEDEVICE',
];

const count = (text: string, type: string): number => (text.match(new RegExp(`=${type}\\(`, 'g')) ?? []).length;

/** Projeto mínimo com um componente cuja família declara a classe IFC dada. */
function projetoComClasse(classe: ClasseIfc): Project {
  const familia: Familia = { ...structuredClone(FAMILIA_ARMARIO), ifc: { classe } };
  const comp: Component = {
    id: 'c1',
    kind: 'component',
    familyId: familia.id,
    typeId: 'A80',
    levelId: 'lv_0',
    order: 1,
    x: 1,
    y: 2,
    z: 0,
    rotation: 0,
    mirrored: false,
    mark: 'M-01',
  };
  const p = createEmptyProject('Classes IFC novas');
  p.componentFamilies = { [familia.id]: familia };
  p.elements[comp.id] = comp;
  return p;
}

describe('exportIfc: classes IFC novas das famílias MEP (ficha M02)', () => {
  for (const classe of CLASSES_NOVAS) {
    it(`${classe}: sai como a classe da família, uma vez`, () => {
      const text = exportIfc(projetoComClasse(classe), EMPTY, { timestamp: TS });
      expect(text).toContain(`=${classe}(`);
      expect(count(text, classe)).toBe(1);
    });
  }
});
