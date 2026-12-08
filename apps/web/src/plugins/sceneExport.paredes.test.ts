/**
 * Paredes e fachadas com materiais PBR 1K CC0, escala e rotação por camada (Parte 5).
 */
import { describe, expect, it } from 'vitest';
import { resolveLevel } from '@hestia/engine';
import {
  PACOTE_FACHADA_MATERIAIS,
  ProjectStore,
  chaveMaterialDaCamada,
  createEmptyProject,
  decodificarChaveMaterialDaCamada,
  makeWall,
  newId,
  type WallType,
} from '@hestia/model';
import { ModelScene } from '@hestia/render';
import { buildSceneContent } from './sceneExport.ts';
import { completarMapasDaBiblioteca } from '../render/integracao/complementosTextura.ts';
import { idTexturaProcedural } from './sceneTexturas.ts';
import { garantirMateriaisDoPacoteNoStore } from '../editor/garantirMateriaisPacote.ts';

function cenaParede(wtOverride: (wt: WallType) => WallType) {
  const s = new ProjectStore(createEmptyProject('parede-pbr'));
  const base = s.project.wallTypes[s.project.defaults.wallTypeId]!;
  const wt = wtOverride(structuredClone(base));
  s.exec({ type: 'upsertWallType', wallType: wt });
  const w = makeWall({
    id: newId('w'),
    typeId: wt.id,
    levelId: 'lv_0',
    a: { x: 0, y: 0 },
    b: { x: 4, y: 0 },
    height: 2.8,
  });
  s.exec({ type: 'addWall', wall: w });
  return { s, wt };
}

describe('Parte 5: paredes PBR, escala e direção na fachada', () => {
  it('camada externa com Bricks051 + escala 2.0 m + rotação 90° propaga para 3D e SceneMaterial com NormalGL/Roughness', () => {
    const { s } = cenaParede((wt) => {
      const camadas = wt.layers.map((l, idx) =>
        idx === 0 ? { ...l, materialId: 'mat_tijolinho_ingles', textura: { escalaMetros: 2, rotacao: 90 } } : l,
      );
      return { ...wt, layers: camadas };
    });

    const lv = resolveLevel(s.project, 'lv_0');
    const ms = new ModelScene({ instanciar: false });
    ms.update(s.project, [lv], { edges: false, shadows: false, dark: false });
    const bruto = buildSceneContent(s.project, ms.scene);
    const completo = completarMapasDaBiblioteca(bruto, s.project, { catalogo: null, base: '', locais: true });

    const expectedId = chaveMaterialDaCamada('mat_tijolinho_ingles', { escalaMetros: 2, rotacao: 90 });
    expect(expectedId).toBe('mat_tijolinho_ingles@tx:2:90');
    expect(decodificarChaveMaterialDaCamada(expectedId)).toEqual({
      baseId: 'mat_tijolinho_ingles',
      escalaMetros: 2,
      rotacao: 90,
    });

    const tijoloMat = completo.materials.find((m) => m.id === expectedId);
    expect(tijoloMat).toBeDefined();
    expect(tijoloMat?.textureMapping?.scaleMeters).toBe(2);
    expect(tijoloMat?.textureMapping?.rotationDeg).toBe(90);
    expect(tijoloMat?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Bricks051'))).toBe(true);
    expect(tijoloMat?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Bricks051_NormalGL'))).toBe(true);
    expect(tijoloMat?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Bricks051_Roughness'))).toBe(true);
    ms.dispose();
  });

  it('camada sem textura customizada mantém o id original do material', () => {
    const { s } = cenaParede((wt) => wt);
    const lv = resolveLevel(s.project, 'lv_0');
    const ms = new ModelScene({ instanciar: false });
    ms.update(s.project, [lv], { edges: false, shadows: false, dark: false });
    const bruto = buildSceneContent(s.project, ms.scene);
    expect(bruto.materials.some((m) => m.id.includes('@tx:'))).toBe(false);
    expect(chaveMaterialDaCamada('mat_reboco')).toBe('mat_reboco');
    expect(chaveMaterialDaCamada('mat_reboco', { rotacao: 0 })).toBe('mat_reboco');
    ms.dispose();
  });

  it('projeto antigo garante materiais do pacote PBR ao gravar camada com fachada', () => {
    const legacy = createEmptyProject('legacy-wall');
    delete legacy.materials.mat_madeira_fachada;
    const s = new ProjectStore(legacy);
    expect(PACOTE_FACHADA_MATERIAIS).toContain('mat_madeira_fachada');
    garantirMateriaisDoPacoteNoStore(s, ['mat_madeira_fachada'], 'pt');
    expect(s.project.materials.mat_madeira_fachada).toBeDefined();
    expect(s.project.materials.mat_madeira_fachada?.aparencia?.textura?.imagemId).toBe('basica:WoodSiding008');
  });
});
