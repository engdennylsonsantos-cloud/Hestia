import { describe, expect, it } from 'vitest';
import { resolveLevel } from '@hestia/engine';
import { ModelScene } from '@hestia/render';
import {
  ProjectStore,
  createEmptyProject,
  familiaDaBiblioteca,
  migrateProject,
  type Component,
  type Familia,
  type Project,
} from '@hestia/model';
import type { SceneContent } from '@hestia/plugin-api';
import { buildSceneContent } from './sceneExport.ts';

/*
 * A lente do spot de embutir chega ao render como difusor emissivo: o catálogo liga `lampadaVisivel`, a malha tem uma
 * lente com o material que o `sceneExport` reconhece (`mat_vidro_incolor` → `comp_vidro_incolor`) e o arquivo antigo,
 * que não gravou o valor, continua com a lente acesa. `false` explícito apaga.
 */

const FAMILIA = 'fam_luz_spot_embutir';

/** Projeto pelo caminho do app: família gravada no projeto e uma instância no nível 0. */
function projeto(familia: Familia, values?: Component['values']): Project {
  const store = new ProjectStore(createEmptyProject('spot-lente'));
  store.exec({ type: 'upsertFamily', family: structuredClone(familia) });
  store.exec({
    type: 'addComponent',
    component: {
      id: 'spot',
      kind: 'component',
      familyId: familia.id,
      typeId: null,
      levelId: 'lv_0',
      x: 2,
      y: 1,
      z: 2.7,
      rotation: 0,
      mirrored: false,
      ...(values ? { values } : {}),
      mark: 'L1',
    },
  });
  return migrateProject(JSON.parse(JSON.stringify(store.project)));
}

function contratoDe(p: Project): SceneContent {
  const cena = new ModelScene({ instanciar: true });
  cena.update(p, p.levels.map((l) => resolveLevel(p, l.id)), { edges: false, shadows: false, dark: false });
  return buildSceneContent(p, cena.scene);
}

/** Grupos da malha do spot (um por material). */
function gruposDoSpot(c: SceneContent): string[] {
  const e = c.entities.find((x) => x.id === 'spot');
  expect(e?.mesh, 'spot com geometria').toBeTruthy();
  return e!.mesh!.groups.map((g) => g.materialId ?? '');
}

describe('spot de embutir — lente emissiva no render', () => {
  const familia = familiaDaBiblioteca(FAMILIA)!;

  it('catálogo: lâmpada visível por padrão e lente no material difusor', () => {
    expect(familia.luz?.lampadaVisivel).toBe(true);
    expect(familia.pecas.find((p) => p.id === 'lente')?.material).toBe('mat_vidro_incolor');
  });

  it('a lente sai com material emissivo', () => {
    const c = contratoDe(projeto(familia));
    const lente = gruposDoSpot(c).find((id) => id.startsWith('comp_vidro_incolor~lum_'));
    expect(lente, 'grupo emissivo da lente').toBeDefined();
    const material = c.materials.find((m) => m.id === lente)!;
    expect(material.emissive).toBeDefined();
    expect(material.emissive!.intensity).toBe(18);
    expect(material.opacity).toBe(1);
  });

  it('falso explícito continua apagado', () => {
    const c = contratoDe(projeto(familia, { 'luz.lampadaVisivel': false }));
    expect(gruposDoSpot(c)).toEqual(['comp_aluminio', 'comp_vidro_incolor']);
    expect(c.materials.find((m) => m.id === 'comp_vidro_incolor')!.emissive).toBeUndefined();
  });

  it('projeto antigo sem o valor gravado mostra a lente acesa', () => {
    const antiga = structuredClone(familia);
    delete antiga.luz!.lampadaVisivel;
    const c = contratoDe(projeto(antiga));
    expect(gruposDoSpot(c).some((id) => id.startsWith('comp_vidro_incolor~lum_'))).toBe(true);
  });
});
