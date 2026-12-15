import { describe, expect, it } from 'vitest';
import type { Polygon } from '@hestia/geom';
import { createEmptyProject } from '../defaults.ts';
import type { Project } from '../types.ts';
import { amb, planta } from './fabrica.ts';
import { PERFIL_PADRAO } from './perfis.ts';
import { plantaAnalisavel } from './plantaAnalisavel.ts';
import { usoDoAmbiente } from './uso.ts';
import { AREA_MINIMA, MENOR_DIMENSAO } from './regras/index.ts';

const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => [[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]];

describe('classificação de ambiente (categoria antes do nome, termos exatos)', () => {
  it('estúdio é escritório e antecâmara do lavabo não é lavabo', () => {
    expect(usoDoAmbiente('Estúdio', undefined)).toMatchObject({ uso: 'escritorio', reconhecido: true });
    expect(usoDoAmbiente('Studio', undefined).uso).toBe('escritorio');
    expect(usoDoAmbiente('Antecâmara do lavabo', undefined)).toMatchObject({ uso: 'circulacao', reconhecido: true });
    expect(usoDoAmbiente('Lavabo', undefined).uso).toBe('lavabo');
  });

  it('a categoria do ambiente manda antes do nome', () => {
    expect(usoDoAmbiente('Sala 1', 'rc_quarto').uso).toBe('quarto');
    expect(usoDoAmbiente('Banheiro', 'rc_circulacao').uso).toBe('circulacao');
    expect(usoDoAmbiente('X1', 'rc_quarto').uso).toBe('quarto');
    expect(usoDoAmbiente('X1', undefined)).toMatchObject({ uso: 'outro', reconhecido: false });
  });

  it('closet de passagem do banho continua closet e não é acusado como banho pequeno', () => {
    expect(usoDoAmbiente('Closet de passagem do banho', undefined)).toMatchObject({ uso: 'closet', reconhecido: true });
    const base: Project = createEmptyProject('t');
    base.elements['r'] = { id: 'r', kind: 'room', levelId: 'lv_0', name: 'Closet de passagem do banho', number: '', point: { x: 1, y: 1 }, order: 1 };
    const pl = plantaAnalisavel(base, { poligonos: { r: rect(0, 0, 1.2, 1.2) } });
    const a = pl.pavimentos[0]!.ambientes[0]!;
    expect(a.uso).toBe('closet');
    expect(AREA_MINIMA.verifica({ planta: pl, perfil: PERFIL_PADRAO })).toEqual([]);
    expect(MENOR_DIMENSAO.verifica({ planta: pl, perfil: PERFIL_PADRAO })).toEqual([]);
    // controle: um banho de verdade do mesmo tamanho é acusado
    const ruim = planta([{ ambientes: [amb('b', 'banho', [0, 0, 1.2, 1.2])] }]);
    expect(AREA_MINIMA.verifica({ planta: ruim, perfil: PERFIL_PADRAO }).length).toBeGreaterThan(0);
    expect(MENOR_DIMENSAO.verifica({ planta: ruim, perfil: PERFIL_PADRAO }).length).toBeGreaterThan(0);
  });
});
