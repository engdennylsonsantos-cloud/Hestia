import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { MalhaTerreno } from '@hestia/engine';
import { ProjectStore, createEmptyProject, defaultOverrides, makeLot, makeTerrain, view3dOf, type Id, type Lot, type Project } from '@hestia/model';
import { resolveLevel } from '@hestia/engine';
import { ModelScene } from './scene3d.ts';
import { COR_LINHA_LOTE_3D, LEVANTAMENTO_LINHA_LOTE } from './lote3d.ts';
import type { FonteTerreno } from './terreno3d.ts';

const lados = (n: number) => Array.from({ length: n }, () => ({ papel: 'lateral' as const, recuo: 0 }));

function loteL1(): Omit<Lot, 'order'> {
  return makeLot({
    id: 'lt1',
    levelId: 'lv_0',
    contorno: [{ x: 2, y: 2 }, { x: 10, y: 2 }, { x: 10, y: 10 }, { x: 2, y: 10 }],
    lados: lados(4),
  });
}

/** Terreno em rampa: cota z = 0,2·x no quadrado (0,0)–(20,20). */
function malhaRampa(): MalhaTerreno {
  return {
    terrenoId: 'tn1',
    partes: [
      {
        regiaoId: null,
        papel: 'superficie',
        positions: [0, 0, 0, 20, 0, 4, 20, 20, 4, 0, 20, 0],
        indices: [0, 1, 2, 0, 2, 3],
      },
    ],
  };
}

function projeto(comTerreno: boolean): Project {
  const s = new ProjectStore(createEmptyProject());
  if (comTerreno) s.exec({ type: 'addTerrain', terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0' }) });
  s.exec({ type: 'addLot', lot: loteL1() });
  return s.project;
}

const fonteRampa: FonteTerreno = { pronto: () => true, malha: () => [malhaRampa()] };

function cena(p: Project, opts: { fonte?: FonteTerreno; hidden?: ReadonlySet<Id> } = {}): ModelScene {
  const ms = new ModelScene({ instanciar: false });
  ms.fonteTerreno = opts.fonte ?? fonteRampa;
  ms.update(p, p.levels.map((l) => resolveLevel(p, l.id)), {
    edges: false,
    shadows: false,
    dark: false,
    ...(opts.hidden ? { hidden: opts.hidden } : {}),
  });
  return ms;
}

function linhasDoLote(ms: ModelScene): THREE.LineSegments[] {
  const out: THREE.LineSegments[] = [];
  ms.scene.traverse((o) => {
    if (o instanceof THREE.LineSegments && o.userData.kind === 'lot') out.push(o);
  });
  return out;
}

function malhasDoLote(ms: ModelScene): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  ms.scene.traverse((o) => {
    if (o instanceof THREE.Mesh && o.userData.kind === 'lot') out.push(o);
  });
  return out;
}

function semLot(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addTerrain', terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0' }) });
  return s.project;
}

describe('linha de divisa do lote no 3D', () => {
  it('acompanha a superfície do terreno em declive (não fica no plano z = 0) e é linha fina de anotação, não malha', () => {
    const ms = cena(projeto(true));
    expect(malhasDoLote(ms)).toHaveLength(0);
    const linhas = linhasDoLote(ms);
    expect(linhas).toHaveLength(1);
    const linha = linhas[0]!;
    expect(linha.userData.lotId).toBe('lt1');
    expect(linha.userData.category).toBe('lot');
    expect(linha.userData.naoRender).toBe(true);
    const material = linha.material as THREE.LineBasicMaterial;
    expect(material.color.getHexString()).toBe(COR_LINHA_LOTE_3D.light.slice(1));
    const pos = linha.geometry.getAttribute('position');
    expect(pos.count).toBeGreaterThan(2);
    const zs: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      zs.push(z);
      // A rampa vale z = 0,2·x: a linha segue a superfície (com o levantamento mínimo para não brigar com as faces).
      expect(z).toBeCloseTo(0.2 * x + LEVANTAMENTO_LINHA_LOTE, 6);
    }
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(1);
    const ids = new Set<Id>();
    ms.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const r of (m.userData.ranges as Array<{ id: string }> | undefined) ?? []) ids.add(r.id);
    });
    expect(ids.has('lt1')).toBe(false);
  });

  it('sem terreno/kernel: a linha existe na cota do nível; exportarVetores leva a linha (a prancha 3D herda)', () => {
    const p = projeto(false);
    const ms = cena(p);
    const linhas = linhasDoLote(ms);
    expect(linhas).toHaveLength(1);
    const pos = linhas[0]!.geometry.getAttribute('position');
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      minZ = Math.min(minZ, pos.getZ(i));
      maxZ = Math.max(maxZ, pos.getZ(i));
    }
    expect(minZ).toBe(0);
    expect(maxZ).toBe(0);
    const vetores = ms.exportarVetores();
    expect(vetores.edges.length).toBeGreaterThan(0);
    expect(vetores.box.min.x).toBeLessThanOrEqual(2);
    expect(vetores.box.max.x).toBeGreaterThanOrEqual(10);
  });

  it('categoria lot desligada na vista 3D some com a linha; outra categoria desligada não afeta', () => {
    const p = projeto(true);
    const v = view3dOf(p);
    const semLot = {
      ...p,
      view3d: { ...v, overrides: { ...defaultOverrides(), lot: { visible: false, transparency: 0, halftone: false } } },
    };
    expect(linhasDoLote(cena(semLot))).toHaveLength(0);
    const semParede = {
      ...p,
      view3d: { ...v, overrides: { ...defaultOverrides(), wall: { visible: false, transparency: 0, halftone: false } } },
    };
    expect(linhasDoLote(cena(semParede))).toHaveLength(1);
  });

  it('lote oculto na vista (Hide in View) não desenha; o terreno sozinho não ganha linha de lote', () => {
    expect(linhasDoLote(cena(projeto(true), { hidden: new Set(['lt1']) }))).toHaveLength(0);
    expect(linhasDoLote(cena(semLot()))).toHaveLength(0);
  });
});
