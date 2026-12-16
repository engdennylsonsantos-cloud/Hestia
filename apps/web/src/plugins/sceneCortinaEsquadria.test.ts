/**
 * A porta ou janela de célula da parede cortina é desenhada no 3D com id virtual (não é elemento do projeto) e precisa
 * chegar à cena do render como entidade própria, com folha e vidro.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import { createEmptyProject, makeWall, ProjectStore, type Project, type WallType } from '@hestia/model';
import { definirGerenciadorDaCortina, idEsquadriaCortina, resolveLevel, servicoCortina } from '@hestia/engine';
import { ModelScene } from '@hestia/render';
import { buildSceneContent } from './sceneExport.ts';

const bytes = readFileSync(new URL('../../../../packages/geom/assets/geom_wasm.wasm', import.meta.url));
let ger: GerenciadorKernelV2 | null = null;

beforeAll(async () => {
  ger = await GerenciadorKernelV2.dosBytes(bytes);
  definirGerenciadorDaCortina(() => ger);
});
afterAll(() => {
  servicoCortina().encerrar();
  definirGerenciadorDaCortina(() => null);
});

/** Projeto mínimo: cortina de 3,6 × 2,4 m (uma célula) com uma porta de correr de 4 folhas no centro. */
function projetoCortinaPorta4(): Project {
  const base = createEmptyProject('Cortina 4 folhas');
  const tipo: WallType = {
    ...base.wallTypes.wt_alv14!,
    id: 'wt_ct',
    name: 'Cortina teste',
    family: 'curtain',
    curtain: {
      depth: 0.1,
      u: { mode: 'fixedNumber', count: 1 },
      v: { mode: 'fixedNumber', count: 1 },
      mullions: {
        interiorVertical: null,
        interiorHorizontal: null,
        borderStart: 'mul_ret_50x100',
        borderEnd: 'mul_ret_50x100',
        borderBottom: 'mul_ret_50x100',
        borderTop: 'mul_ret_50x100',
        corner: null,
        joinPriority: 'vertical',
      },
      defaultPanelTypeId: 'pnl_vidro_10',
    },
    layers: [],
    strips: [],
    wrapInserts: 'none',
    wrapEnds: 'none',
  };
  const s = new ProjectStore({ ...base, wallTypes: { ...base.wallTypes, wt_ct: tipo } });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'ct1', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 3.6, y: 0 }, height: 2.4 }) });
  s.exec({
    type: 'setCellOpening',
    wallId: 'ct1',
    i: 0,
    j: 0,
    openingTypeId: 'ot_pcorrer4_320x210',
    flipHand: false,
    flipFacing: false,
    mark: 'P-96',
    fit: 'cell',
    align: 'center',
    fundir: false,
  });
  return s.project;
}

function cena(p: Project, ocultos?: Set<string>) {
  const ms = new ModelScene({ instanciar: false });
  try {
    ms.update(p, p.levels.map((l) => resolveLevel(p, l.id)), { edges: false, shadows: true, dark: false, ...(ocultos ? { hidden: ocultos } : {}) });
    return buildSceneContent(p, ms.scene, { catalogo: null, base: '' });
  } finally {
    ms.dispose();
  }
}

describe('esquadria de célula da parede cortina na cena do render', () => {
  it('vira entidade com malha, nível e materiais existentes na cena', () => {
    const p = projetoCortinaPorta4();
    const c = cena(p);
    const porta = c.entities.find((e) => e.id === idEsquadriaCortina('ct1', 0, 0));
    expect(porta).toBeDefined();
    expect(porta!.kind).toBe('door');
    expect(porta!.levelId).toBe('lv_0');
    expect(porta!.mesh!.indices!.length).toBeGreaterThan(0);
    const ids = new Set(c.materials.map((m) => m.id));
    const grupos = porta!.mesh!.groups ?? [];
    expect(grupos.length).toBeGreaterThan(1);
    for (const g of grupos) expect(ids.has(g.materialId!)).toBe(true);
    expect(grupos.some((g) => (c.materials.find((m) => m.id === g.materialId)?.opacity ?? 1) < 1)).toBe(true);
  });

  it('some junto com a cortina oculta', () => {
    const c = cena(projetoCortinaPorta4(), new Set(['ct1']));
    expect(c.entities.some((e) => e.id.startsWith('cortina-esq|'))).toBe(false);
  });
});
