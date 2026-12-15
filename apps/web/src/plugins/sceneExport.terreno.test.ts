import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolveLevel, type MalhaTerreno } from '@hestia/engine';
import { MATERIAL_TERRENO_PADRAO, ProjectStore, createEmptyProject, makeTerrain, makeTerrainRegion, type Project } from '@hestia/model';
import { ModelScene } from '@hestia/render';
import { buildSceneContent } from './sceneExport.ts';

const quad = (x0: number, y0: number, x1: number, y1: number, z: number) => ({
  positions: [x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z],
  indices: [0, 1, 2, 0, 2, 3],
});

function malhaDe(id: string, regiaoId: string | null): MalhaTerreno {
  const partes: MalhaTerreno['partes'] = [
    { regiaoId: null, papel: 'superficie', ...quad(0, 0, 20, 20, 2) },
    { regiaoId: null, papel: 'saia', positions: [0, 0, 0, 20, 0, 0, 20, 0, 2, 0, 0, 2], indices: [0, 1, 2, 0, 2, 3] },
    { regiaoId: null, papel: 'base', ...quad(0, 0, 20, 20, 0) },
  ];
  if (regiaoId) partes.push({ regiaoId, papel: 'superficie', ...quad(5, 5, 15, 15, 2.01) });
  return { terrenoId: id, partes };
}

function cenaComTerreno(p: Project, malha: MalhaTerreno): ModelScene {
  const ms = new ModelScene({ instanciar: false });
  ms.fonteTerreno = { pronto: () => true, malha: () => [malha] };
  ms.update(p, p.levels.map((l) => resolveLevel(p, l.id)), { edges: false, shadows: false, dark: false });
  return ms;
}

function gruposDaMalhaDoTerreno(ms: ModelScene, id: string): string[] {
  const out: string[] = [];
  const grupos: THREE.Object3D[] = [];
  ms.scene.traverse((o) => {
    if (o.userData['terrenoId'] === id) grupos.push(o);
  });
  for (const g of grupos) {
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mid = o.userData['materialId'];
      if (typeof mid === 'string') out.push(mid);
    });
  }
  return out;
}

describe('exportação de cena: material do terreno e da região', () => {
  it('leva o material do terreno e o da região ao contrato, com a textura procedural de cada um', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addTerrain', terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0', pontos: [0, 0, 1, 20, 0, 1, 20, 20, 1, 0, 20, 1], materialId: 'mat_terra' }) });
    s.exec({ type: 'addTerrainRegion', regiao: makeTerrainRegion({ id: 'rg1', levelId: 'lv_0', terrenoId: 'tn1', contorno: [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 15 }, { x: 5, y: 15 }], papel: 'plataforma', cota: 2, materialId: 'mat_brita' }) });
    const p = s.project;
    const ms = cenaComTerreno(p, malhaDe('tn1', 'rg1'));

    // No 3D o lote do terreno tem o material do terreno e a região tem o próprio material.
    expect(gruposDaMalhaDoTerreno(ms, 'tn1')).toContain('mat_terra');
    expect(gruposDaMalhaDoTerreno(ms, 'tn1')).toContain('mat_brita');

    const conteudo = buildSceneContent(p, ms.scene);
    const terreno = conteudo.entities.find((e) => e.id === 'tn1')!;
    const regiao = conteudo.entities.find((e) => e.id === 'rg1')!;
    expect(terreno.materialIds).toEqual(['mat_terra']);
    expect(regiao.materialIds).toEqual(['mat_brita']);
    expect(terreno.mesh?.groups.map((g) => g.materialId)).toEqual(['mat_terra']);
    expect(regiao.mesh?.groups.map((g) => g.materialId)).toEqual(['mat_brita']);

    const terra = conteudo.materials.find((m) => m.id === 'mat_terra')!;
    const brita = conteudo.materials.find((m) => m.id === 'mat_brita')!;
    expect(terra.color).toBe('#8b6b4a');
    expect(terra.textures).toEqual([{ slot: 'color', textureId: expect.stringMatching(/^proc-[0-9a-f]{16}$/) }]);
    expect(brita.color).toBe('#9b9a96');
    expect(brita.textures).toEqual([{ slot: 'color', textureId: expect.stringMatching(/^proc-[0-9a-f]{16}$/) }]);
    expect(conteudo.textures.map((t) => t.hash)).toEqual(expect.arrayContaining(['proc:comp_terra@1', 'proc:comp_brita@1']));
  });

  it('projeto antigo sem material: o 3D mantém a cor antiga e o render recebe o gramado padrão com textura', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addTerrain', terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0', pontos: [0, 0, 1, 20, 0, 1, 20, 20, 1, 0, 20, 1], color: '#112233' }) });
    const p = s.project;
    expect(p.materials[MATERIAL_TERRENO_PADRAO]).toBeUndefined();
    const ms = cenaComTerreno(p, malhaDe('tn1', null));
    expect(gruposDaMalhaDoTerreno(ms, 'tn1')).toEqual(['tn_cor_112233']);

    const conteudo = buildSceneContent(p, ms.scene);
    const terreno = conteudo.entities.find((e) => e.id === 'tn1')!;
    expect(terreno.materialIds).toEqual(['mat_grama']);
    expect(terreno.mesh?.groups.map((g) => g.materialId)).toEqual(['mat_grama']);
    const grama = conteudo.materials.find((m) => m.id === 'mat_grama')!;
    expect(grama.color).toBe('#7f9f5c');
    expect(grama.textures).toEqual([{ slot: 'color', textureId: expect.stringMatching(/^proc-[0-9a-f]{16}$/) }]);
    expect(conteudo.textures.map((t) => t.hash)).toContain('proc:comp_grama@1');
  });
});
