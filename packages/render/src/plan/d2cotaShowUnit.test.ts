import { describe, expect, it } from 'vitest';
import { createEmptyProject, dimensionStyleOf, ProjectStore, type Project, type SpotAnnotation, type SpotFamily } from '@hestia/model';
import { spotAnnotationOps } from './extraAnnotations.ts';
import { noteOps } from './notes.ts';
import { defaultPaint } from './style.ts';

const PAINT = () => ({ ...defaultPaint('annotation', 40), color: '#000000' });
const elevacao = (familyId?: string): SpotAnnotation => ({
  id: 'sp1',
  kind: 'elevation',
  target: { x: 0, y: 0 },
  at: { x: 5, y: 5 },
  showLeader: true,
  z: 3,
  ...(familyId ? { familyId } : {}),
});
const coordenada = (familyId?: string): SpotAnnotation => ({
  id: 'sp2',
  kind: 'coordinate',
  target: { x: 10, y: 20 },
  at: { x: 30, y: 40 },
  showLeader: true,
  ...(familyId ? { familyId } : {}),
});

function storeComFamilias(unit: SpotFamily['unit'] = 'project'): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({
    type: 'upsertSpotFamily',
    family: {
      id: 'sf_elev_sem',
      name: 'Elevação sem unidade',
      kind: 'elevation',
      planSymbol: 'target-bw',
      sectionSymbol: 'triangle-bw',
      symbolMm: 3.6,
      textMm: 2.2,
      base: 'project',
      prefix: '',
      precision: 2,
      unit,
      showLeader: false,
      showUnit: false,
    },
  });
  s.exec({
    type: 'upsertSpotFamily',
    family: {
      id: 'sf_coord_sem',
      name: 'Coordenada sem unidade',
      kind: 'coordinate',
      planSymbol: 'target-bw',
      sectionSymbol: 'triangle-bw',
      symbolMm: 3.4,
      textMm: 2.0,
      base: 'project',
      prefix: '',
      precision: 2,
      unit,
      showLeader: true,
      showUnit: false,
    },
  });
  return s;
}

const textoElev = (p: Project, fam?: string): string =>
  spotAnnotationOps(p, 'lv_0', [elevacao(fam)], PAINT(), 100, { levelElevation: 0 }).labels[0]!.text;
const textoCoord = (p: Project, fam?: string): string =>
  spotAnnotationOps(p, 'lv_0', [coordenada(fam)], PAINT(), 100).labels[0]!.text;

describe('mostrar unidade nas cotas de nível e coordenada', () => {
  it('padrão (campo ausente) continua mostrando a unidade', () => {
    const p = createEmptyProject();
    expect(textoElev(p)).toBe('+3,00 m');
    expect(textoCoord(p)).toBe('N +20,00 m\nE +10,00 m');
  });

  it('showUnit false tira a unidade e mantém sinal e prefixo N/E', () => {
    const s = storeComFamilias();
    expect(textoElev(s.project, 'sf_elev_sem')).toBe('+3,00');
    expect(textoCoord(s.project, 'sf_coord_sem')).toBe('N +20,00\nE +10,00');
  });

  it('showUnit false com unidade explícita mm converte e omite o símbolo', () => {
    const s = storeComFamilias('mm');
    expect(textoElev(s.project, 'sf_elev_sem')).toBe('+3000,00');
  });

  it('cota de distância sem unidade no desenho da planta', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'setDimensionStyle', patch: { showUnit: false } });
    s.exec({ type: 'addDimension', levelId: 'lv_0', dimension: { id: 'd1', a: { x: 0, y: 0 }, b: { x: 3.25, y: 0 }, offset: 1 } });
    const ops = noteOps(
      s.project,
      'lv_0',
      defaultPaint('annotation', 40),
      { ink: '#000000', select: '#0000ff', selection: [], dimStyle: dimensionStyleOf(s.project.settings) },
      100,
    );
    expect(ops.labels.map((l) => l.text)).toContain('3,25');
    expect(ops.labels.map((l) => l.text)).not.toContain('3,25 m');
  });
});
