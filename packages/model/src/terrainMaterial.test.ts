import { describe, expect, it } from 'vitest';
import {
  MATERIAL_TERRENO_PADRAO,
  ProjectStore,
  catalogoMateriais,
  createEmptyProject,
  isTerrain,
  isTerrainRegion,
  makeTerrain,
  makeTerrainRegion,
  materialDoCatalogoUnico,
  migrateProject,
  type Terrain,
  type TerrainRegion,
} from './index.ts';

const TRES = [
  { x: 2, y: 2 },
  { x: 6, y: 2 },
  { x: 6, y: 6 },
];

describe('materiais de terreno na biblioteca única', () => {
  it('grama, terra, brita e cascalho existem no catálogo do projeto, com textura procedural própria', () => {
    const esperado = [
      ['mat_grama', 'Grama', 'Grass', 'Césped', '#7f9f5c', 'grass', 'comp_grama', 0.92],
      ['mat_terra', 'Terra', 'Soil', 'Tierra', '#8b6b4a', 'earth', 'comp_terra', 0.96],
      ['mat_brita', 'Brita', 'Crushed stone', 'Grava triturada', '#9b9a96', 'gravel', 'comp_brita', 0.9],
      ['mat_cascalho', 'Cascalho', 'Pebbles', 'Cascajo', '#a8a094', 'gravel', 'comp_cascalho', 0.88],
    ] as const;
    for (const [id, pt, en, es, cor, hatch, imagemId, rugosidade] of esperado) {
      const m = materialDoCatalogoUnico(id)!;
      expect(m.color, id).toBe(cor);
      expect(m.hatch, id).toBe(hatch);
      expect(m.aparencia?.textura?.imagemId, id).toBe(imagemId);
      expect(m.aparencia?.rugosidade, id).toBe(rugosidade);
      expect(materialDoCatalogoUnico(id, 'pt')!.name, id).toBe(pt);
      expect(materialDoCatalogoUnico(id, 'en')!.name, id).toBe(en);
      expect(materialDoCatalogoUnico(id, 'es')!.name, id).toBe(es);
    }
  });

  it('a biblioteca de interface publica os quatro; o padrão de terreno é o gramado', () => {
    const biblioteca = catalogoMateriais('pt');
    for (const id of ['mat_grama', 'mat_terra', 'mat_brita', 'mat_cascalho']) {
      const m = biblioteca.find((x) => x.id === id);
      expect(m, id).toBeDefined();
      expect(m!.aparencia?.textura?.imagemId).toMatch(/^comp_/);
    }
    expect(MATERIAL_TERRENO_PADRAO).toBe('mat_grama');
  });
});

describe('persistência do material do terreno e da região', () => {
  it('grava materialId no terreno e na região, cria o material da biblioteca no projeto e sobrevive a salvar/abrir', () => {
    const s = new ProjectStore(createEmptyProject());
    expect(s.project.materials['mat_grama']).toBeUndefined();
    s.exec({
      type: 'addTerrain',
      terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0', pontos: [0, 0, 1, 10, 0, 1, 10, 10, 1, 0, 10, 1], materialId: 'mat_terra' }),
    });
    s.exec({
      type: 'addTerrainRegion',
      regiao: makeTerrainRegion({ id: 'rg1', levelId: 'lv_0', terrenoId: 'tn1', contorno: TRES, papel: 'plataforma', cota: 2, materialId: 'mat_cascalho' }),
    });
    const tn = s.project.elements.tn1 as Terrain;
    const rg = s.project.elements.rg1 as TerrainRegion;
    expect(tn.materialId).toBe('mat_terra');
    expect(rg.materialId).toBe('mat_cascalho');
    // O comando traz o material da biblioteca única para o projeto (com textura própria).
    expect(s.project.materials['mat_terra']?.aparencia?.textura?.imagemId).toBe('comp_terra');
    expect(s.project.materials['mat_cascalho']?.aparencia?.textura?.imagemId).toBe('comp_cascalho');

    const json = JSON.parse(JSON.stringify(s.project)) as Record<string, unknown>;
    const volta = migrateProject(json);
    expect(volta.elements.tn1).toEqual(s.project.elements.tn1);
    expect(volta.elements.rg1).toEqual(s.project.elements.rg1);
    expect(volta.materials['mat_terra']?.aparencia?.textura?.imagemId).toBe('comp_terra');

    // Trocar o material pelo painel (updateTerrainRegion/updateTerrain) também persiste.
    const s2 = new ProjectStore(volta);
    s2.exec({ type: 'updateTerrain', id: 'tn1', patch: { materialId: 'mat_brita' } });
    s2.exec({ type: 'updateTerrainRegion', id: 'rg1', patch: { materialId: 'mat_grama' } });
    expect((s2.project.elements.tn1 as Terrain).materialId).toBe('mat_brita');
    expect((s2.project.elements.rg1 as TerrainRegion).materialId).toBe('mat_grama');
    expect(s2.project.materials['mat_brita']?.aparencia?.textura?.imagemId).toBe('comp_brita');
    s2.undo();
    expect((s2.project.elements.rg1 as TerrainRegion).materialId).toBe('mat_cascalho');
    s2.undo();
    expect((s2.project.elements.tn1 as Terrain).materialId).toBe('mat_terra');
  });

  it('limpar o material volta o terreno/região a herdar o padrão sem apagar os outros campos', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addTerrain', terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0', materialId: 'mat_grama' }) });
    s.exec({ type: 'addTerrainRegion', regiao: makeTerrainRegion({ id: 'rg1', levelId: 'lv_0', terrenoId: 'tn1', contorno: TRES, materialId: 'mat_brita' }) });
    s.exec({ type: 'updateTerrain', id: 'tn1', patch: { materialId: undefined } });
    s.exec({ type: 'updateTerrainRegion', id: 'rg1', patch: { materialId: undefined } });
    expect((s.project.elements.tn1 as Terrain).materialId).toBeUndefined();
    expect((s.project.elements.rg1 as TerrainRegion).materialId).toBeUndefined();
    expect(isTerrain(s.project.elements.tn1)).toBe(true);
    expect(isTerrainRegion(s.project.elements.rg1)).toBe(true);
  });
});
