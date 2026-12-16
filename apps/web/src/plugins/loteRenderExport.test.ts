import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolveLevel } from '@hestia/engine';
import { ProjectStore, createEmptyProject, makeLot, makeTerrain, makeWall, type Project } from '@hestia/model';
import { ModelScene } from '@hestia/render';
import { buildSceneContent, extractElementMeshes } from './sceneExport.ts';

/**
 * A linha de divisa do lote é desenhada na vista 3D de trabalho (e herda na prancha 3D), mas NÃO entra no export de cena
 * do render fotorrealista: lá a linha de anotação poluiria a imagem.
 */
function projeto(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 } }) });
  s.exec({
    type: 'addLot',
    lot: makeLot({
      id: 'lt1',
      levelId: 'lv_0',
      contorno: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 30 }, { x: 0, y: 30 }],
      lados: [0, 1, 2, 3].map(() => ({ papel: 'lateral' as const, recuo: 0 })),
    }),
  });
  return s.project;
}

function cenaDe(p: Project): ModelScene {
  const ms = new ModelScene({ instanciar: false });
  ms.update(p, p.levels.map((l) => resolveLevel(p, l.id)), { edges: false, shadows: false, dark: false });
  return ms;
}

function linhasDoLote(ms: ModelScene): THREE.LineSegments[] {
  const out: THREE.LineSegments[] = [];
  ms.scene.traverse((o) => {
    if (o instanceof THREE.LineSegments && o.userData.kind === 'lot') out.push(o);
  });
  return out;
}

describe('export de cena do render: linha de divisa do lote fica de fora', () => {
  it('a linha do lote existe na cena 3D, mas não vira entidade nem malha no export do render', () => {
    const p = projeto();
    const ms = cenaDe(p);
    expect(linhasDoLote(ms)).toHaveLength(1);
    const semTexturas = { catalogo: null, base: '', procedurais: false };
    expect(buildSceneContent(p, ms.scene, semTexturas).entities.some((e) => e.id === 'lt1')).toBe(false);
    expect(extractElementMeshes(ms.scene, () => null, new Set()).has('lt1')).toBe(false);
    const conteudo = buildSceneContent(p, ms.scene, semTexturas);
    expect(conteudo.entities.some((e) => e.id === 'w1')).toBe(true);
    const malhasDoLote = [...conteudo.entities].filter((e) => e.mesh?.groups.some((g) => g.materialId?.includes('lot')));
    expect(malhasDoLote).toHaveLength(0);
  });

  it('com um plano de terreno fake, a linha 3D segue o terreno e continua fora do export do render', () => {
    const st = new ProjectStore(projeto());
    st.exec({ type: 'addTerrain', terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0' }) });
    const p = st.project;
    const ms = cenaDe(p);
    const malha = {
      terrenoId: 'tn1',
      partes: [{ regiaoId: null, papel: 'superficie' as const, positions: [0, 0, 0, 20, 0, 4, 20, 20, 4, 0, 20, 0], indices: [0, 1, 2, 0, 2, 3] }],
    };
    ms.fonteTerreno = { pronto: () => true, malha: () => [malha] };
    ms.update(p, p.levels.map((l) => resolveLevel(p, l.id)), { edges: false, shadows: false, dark: false });
    const linha = linhasDoLote(ms)[0]!;
    const pos = linha.geometry.getAttribute('position');
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) maxZ = Math.max(maxZ, pos.getZ(i));
    expect(maxZ).toBeGreaterThan(1);
    expect(buildSceneContent(p, ms.scene, { catalogo: null, base: '', procedurais: false }).entities.some((e) => e.id === 'lt1')).toBe(false);
  });
});
