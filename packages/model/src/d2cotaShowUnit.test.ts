import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIMENSION_STYLE,
  ProjectStore,
  createEmptyProject,
  dimensionFamilyIssue,
  dimensionFamilyStyleOf,
  dimensionStyleFor,
  dimensionStyleOf,
  formatDimension,
  migrateProject,
  serializeProject,
  spotFamilyFor,
  type Dimension,
  type SpotFamily,
} from './index.ts';

const dim = (over: Partial<Dimension> = {}): Dimension => ({ id: 'd1', a: { x: 0, y: 0 }, b: { x: 3.25, y: 0 }, offset: 1, ...over });

const spotFam = (over: Partial<SpotFamily> = {}): SpotFamily => ({
  id: 'sf_sem',
  name: 'Elevação sem unidade',
  kind: 'elevation',
  planSymbol: 'target-bw',
  sectionSymbol: 'triangle-bw',
  symbolMm: 3.6,
  textMm: 2.2,
  base: 'project',
  prefix: '',
  precision: 2,
  unit: 'project',
  showLeader: false,
  ...over,
});

describe('mostrar unidade nas cotas: formato e persistência', () => {
  it('formata com unidade por padrão e sem unidade quando desligado', () => {
    const d = dim();
    expect(formatDimension(d, 3.25)).toBe('3,25 m');
    expect(formatDimension(d, 3.25, undefined, { showUnit: true })).toBe('3,25 m');
    expect(formatDimension(d, 3.25, undefined, { showUnit: false })).toBe('3,25');
    expect(formatDimension(dim({ unit: 'cm' }), 3.25, undefined, { showUnit: false })).toBe('325,00');
    expect(formatDimension(dim({ unit: 'mm' }), 3.25, undefined, { showUnit: true })).toBe('3250,00 mm');
  });

  it('estilo global e família nomeada sem unidade sobrevivem ao arquivo', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'setDimensionStyle', patch: { showUnit: false } });
    s.exec({ type: 'upsertDimensionFamily', family: { ...DEFAULT_DIMENSION_STYLE, id: 'fam_sem', name: 'Sem unidade', showUnit: false } });
    const d = dim();
    expect(formatDimension(d, 3.25, undefined, { showUnit: dimensionStyleOf(s.project.settings).showUnit })).toBe('3,25');
    expect(formatDimension(d, 3.25, undefined, { showUnit: dimensionStyleFor(s.project.settings, { familyId: 'fam_sem' }).showUnit })).toBe('3,25');
    const salvo = migrateProject(JSON.parse(serializeProject(s.project)));
    expect(dimensionStyleOf(salvo.settings).showUnit).toBe(false);
    expect(dimensionFamilyStyleOf(salvo.settings, 'fam_sem').showUnit).toBe(false);
    expect(dimensionFamilyIssue({ ...DEFAULT_DIMENSION_STYLE, id: 'fam_sem', name: 'Sem unidade', showUnit: false })).toBeNull();
  });

  it('família de cota de nível/coordenada sem unidade persiste e mantém o padrão quando o campo falta', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'upsertSpotFamily', family: spotFam({ showUnit: false }) });
    const salvo = migrateProject(JSON.parse(serializeProject(s.project)));
    expect(spotFamilyFor(salvo.settings, 'elevation', 'sf_sem').showUnit).toBe(false);

    const { showUnit: _u, ...antiga } = spotFam({ id: 'sf_old', name: 'Antiga', showUnit: false });
    void _u;
    const projetoAntigo = { ...s.project, settings: { ...s.project.settings, spotFamilies: [antiga] } };
    const lido = migrateProject(JSON.parse(JSON.stringify(projetoAntigo)));
    expect(spotFamilyFor(lido.settings, 'elevation', 'sf_old').showUnit).toBeUndefined();
    expect(spotFamilyFor(lido.settings, 'elevation', 'sf_old').showUnit !== false).toBe(true);
  });
});
