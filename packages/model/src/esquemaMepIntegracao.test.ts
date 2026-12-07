import { describe, expect, it } from 'vitest';
import { LINE_STYLES_DEFAULT, SCHEMA_VERSION, createEmptyProject, migrateProject } from './index.ts';

/*
 * Integração MEP × 0.2.8 (esquema): a 0.2.8 parou em 33 (sem migração própria) e o ramo MEP trouxe 33 → 34 → 35. As duas
 * linhas de campos aditivos (0.2.8: estilos de linha, luz da instância, sobreposições; MEP: circuitos, ligações, inclinação)
 * têm de sobreviver à cadeia, e um projeto de qualquer versão antiga abre na versão atual.
 */

/** Projeto como a 0.2.8 gravava (versão 33) com campos aditivos que a main tem e o MEP não conhece. */
function projeto028(): Record<string, unknown> {
  const p = JSON.parse(JSON.stringify(createEmptyProject())) as Record<string, unknown>;
  p.schemaVersion = 33;
  p.lineStyles = LINE_STYLES_DEFAULT.map((s) => ({ ...s }));
  return p;
}

describe('esquema: integração MEP com a 0.2.8', () => {
  it('a versão atual é 35 (a main parou em 33; o MEP traz 34 e 35)', () => {
    expect(SCHEMA_VERSION).toBe(35);
  });

  it('projeto da 0.2.8 (versão 33) abre como 35 e preserva os estilos de linha', () => {
    const raw = projeto028();
    const p = migrateProject(raw);
    expect(p.schemaVersion).toBe(35);
    expect(p.lineStyles).toEqual(LINE_STYLES_DEFAULT);
  });

  it('a migração 33 → 35 só troca a versão: o resto do arquivo é byte a byte o mesmo', () => {
    const raw = projeto028();
    const esperado = JSON.stringify(migrateProject({ ...raw, schemaVersion: 35 }));
    expect(JSON.stringify(migrateProject(raw))).toBe(esperado);
  });

  it('projeto 0.2.8 com componente de luz (lightOn, dimmer, sobreposições) e instância MEP convivem', () => {
    const raw = projeto028();
    raw.elements = {
      c1: {
        id: 'c1', kind: 'component', levelId: 'lv_0', order: 1, familyId: 'fam_luz_pendente', x: 1, y: 2, z: 2.5,
        rotation: 0, mirrored: false, mark: 'L1', lightOn: false, lightDimmer: 0.5, inclinacao: [0.1, 0],
      },
    };
    const p = migrateProject(raw);
    const c = p.elements.c1 as unknown as { lightOn?: boolean; lightDimmer?: number; inclinacao?: [number, number] };
    expect(c.lightOn).toBe(false);
    expect(c.lightDimmer).toBe(0.5);
    expect(c.inclinacao).toEqual([0.1, 0]);
  });

  it('projeto vazio de QUALQUER versão antiga (1 a 34) abre na versão atual sem erro', () => {
    for (let v = 1; v <= 34; v += 1) {
      const raw = JSON.parse(JSON.stringify(createEmptyProject())) as Record<string, unknown>;
      raw.schemaVersion = v;
      expect(migrateProject(raw).schemaVersion, `versão ${v}`).toBe(35);
    }
  });

  it('arquivo de versão futura (36) é recusado', () => {
    const raw = JSON.parse(JSON.stringify(createEmptyProject())) as Record<string, unknown>;
    raw.schemaVersion = 36;
    expect(() => migrateProject(raw)).toThrow(/36/);
  });
});
