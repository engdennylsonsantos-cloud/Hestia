/**
 * Móveis do catálogo com materiais do pacote PBR 1K CC0 (Parte 4): peças padrão e troca na aba Acabamento.
 */
import { describe, expect, it } from 'vitest';
import { resolveLevel } from '@hestia/engine';
import {
  FAMILIA_ARMARIO,
  MATERIAIS_PACOTE_MOVEIS,
  ProjectStore,
  createEmptyProject,
  familiaDaBiblioteca,
  materialProjetoDoAcabamento,
  type Component,
} from '@hestia/model';
import { ModelScene } from '@hestia/render';
import { buildSceneContent } from './sceneExport.ts';
import { completarMapasDaBiblioteca } from '../render/integracao/complementosTextura.ts';
import { idTexturaProcedural } from './sceneTexturas.ts';
import { aplicarAcabamentoComponentes } from '../ui/componentPropAcoes.ts';
import { montarMateriaisFamilia } from '../ui/familia/familiaMateriais3d.ts';

function cenaMoveis() {
  const s = new ProjectStore(createEmptyProject('moveis-pbr'));
  const f = familiaDaBiblioteca('fam_armario_baixo') ?? FAMILIA_ARMARIO;
  s.exec({ type: 'upsertFamily', family: structuredClone(f) });
  const c1: Component = {
    id: 'm1',
    kind: 'component',
    familyId: f.id,
    typeId: f.tipos[0]!.id,
    levelId: 'lv_0',
    order: 1,
    x: 1,
    y: 1,
    z: 0,
    rotation: 0,
    mirrored: false,
    mark: 'm1',
  };
  s.exec({ type: 'addComponent', component: c1 });
  return s;
}

describe('Parte 4: móveis do catálogo com pacote PBR 1K e aba Acabamento', () => {
  it('móveis do catálogo recebem mapas PBR locais 1K no render desktop (comp_corpo / comp_porta / comp_tampo)', () => {
    const s = cenaMoveis();
    const lv = resolveLevel(s.project, 'lv_0');
    const ms = new ModelScene({ instanciar: false });
    ms.update(s.project, [lv], { edges: false, shadows: false, dark: false });
    const bruto = buildSceneContent(s.project, ms.scene);
    const completo = completarMapasDaBiblioteca(bruto, s.project, { catalogo: null, base: '', locais: true });

    expect(materialProjetoDoAcabamento('comp_corpo')).toBe('mat_carvalho_claro');
    expect(materialProjetoDoAcabamento('comp_tampo')).toBe('mat_granito_sao_gabriel');

    const corpoMat = completo.materials.find((m) => m.id === 'comp_corpo');
    expect(corpoMat?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Wood022_NormalGL'))).toBe(true);
    expect(corpoMat?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Wood022_Roughness'))).toBe(true);
    ms.dispose();
  });

  it('troca corpo, porta e tampo para materiais diretos do pacote PBR via aplicarAcabamentoComponentes', () => {
    const s = cenaMoveis();
    aplicarAcabamentoComponentes(s, ['m1'], 'acabCorpo', 'mat_nogueira');
    aplicarAcabamentoComponentes(s, ['m1'], 'acabPorta', 'mat_laca_branca');
    aplicarAcabamentoComponentes(s, ['m1'], 'acabTampo', 'mat_quartzo_branco');

    const lv = resolveLevel(s.project, 'lv_0');
    const ms = new ModelScene({ instanciar: false });
    ms.update(s.project, [lv], { edges: false, shadows: false, dark: false });
    const bruto = buildSceneContent(s.project, ms.scene);
    const ent = bruto.entities.find((x) => x.id === 'm1')!;
    const matIds = new Set(ent.mesh?.groups.map((g) => g.materialId).filter(Boolean));
    expect(matIds.has('mat_nogueira')).toBe(true);
    expect(matIds.has('mat_laca_branca')).toBe(true);
    expect(matIds.has('mat_quartzo_branco')).toBe(true);

    const nog = bruto.materials.find((m) => m.id === 'mat_nogueira');
    expect(nog?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Wood051'))).toBe(true);
    ms.dispose();
  });

  it('aba Acabamento do editor de famílias lista todos os 10 materiais do pacote de móveis sem corte', () => {
    const s = cenaMoveis();
    const { lista } = montarMateriaisFamilia(Object.values(s.project.materials));
    const ids = new Set(lista.map((m) => m.id));
    for (const id of MATERIAIS_PACOTE_MOVEIS) {
      expect(ids.has(id), id).toBe(true);
    }
  });
});
