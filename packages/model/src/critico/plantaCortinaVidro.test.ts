import { describe, expect, it } from 'vitest';
import type { Polygon } from '@hestia/geom';
import { createEmptyProject } from '../defaults.ts';
import { ProjectStore } from '../history.ts';
import { makeRoom } from '../room.ts';
import { makeWall } from '../wall.ts';
import type { OpeningType, Project, WallType } from '../types.ts';
import type { CurtainSpec } from '../wallCurtainTypes.ts';
import { plantaAnalisavel } from './plantaAnalisavel.ts';
import { PERFIL_PADRAO } from './perfis.ts';
import { SEM_JANELA } from './regras/index.ts';

const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => [[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]];

const cortina = (): CurtainSpec => ({
  depth: 0.1,
  u: { mode: 'fixedNumber', count: 4 },
  v: { mode: 'fixedNumber', count: 2 },
  mullions: {
    interiorVertical: 'mul_ret_50x100',
    interiorHorizontal: 'mul_ret_50x100',
    borderStart: 'mul_ret_50x100',
    borderEnd: 'mul_ret_50x100',
    borderBottom: 'mul_ret_50x100',
    borderTop: 'mul_ret_50x100',
    corner: null,
    joinPriority: 'vertical',
  },
  defaultPanelTypeId: 'pnl_vidro_10',
});

function projetoCortina(): { store: ProjectStore; p: Project } {
  const store = new ProjectStore(createEmptyProject('t'));
  const base = store.project.wallTypes.wt_alv14!;
  const tipo: WallType = { ...base, id: 'wt_ct', name: 'Cortina', family: 'curtain', curtain: cortina(), layers: [] };
  store.exec({ type: 'upsertWallType', wallType: tipo });
  store.exec({ type: 'addWall', wall: makeWall({ id: 'ct', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 4, y: 0 }, b: { x: 0, y: 0 }, height: 3 }) });
  store.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'Sala', number: '', point: { x: 2, y: 2 }, categoryId: 'rc_sala' }) });
  return { store, p: store.project };
}

const analisa = (p: Project) => plantaAnalisavel(p, { poligonos: { r: rect(0.1, 0.1, 3.9, 3.9) } });

describe('parede cortina e porta de vidro como área de janela', () => {
  it('parede cortina de vidro ilumina a sala toda e evita o aviso de ambiente sem janela', () => {
    const { p } = projetoCortina();
    const pl = analisa(p);
    const sala = pl.pavimentos[0]!.ambientes[0]!;
    expect(sala.temJanelaExterior).toBe(true);
    expect(sala.areaJanelas).toBeCloseTo(12, 6); // 4 × 3 m
    expect(sala.areaVentilacao).toBeCloseTo(0, 6); // vidro fixo, sem esquadria operável
    expect(SEM_JANELA.verifica({ planta: pl, perfil: PERFIL_PADRAO })).toEqual([]);
  });

  it('painel sólido não conta como vidro; janela numa célula conta a parte operável', () => {
    const { store } = projetoCortina();
    const janela: OpeningType = {
      id: 'ot_j_teste', kind: 'window', name: 'Janela de correr teste', width: 0.8, height: 1.2, sill: 0, leaves: 2, plan: 'sliding',
      frameMaterialId: 'mat_aluminio', glassMaterialId: 'mat_vidro', closure: 'inherit',
    };
    store.exec({ type: 'upsertOpeningType', openingType: janela });
    store.exec({ type: 'setCellPanel', wallId: 'ct', i: 0, j: 0, panelTypeId: 'pnl_solido_alu_4' });
    store.exec({ type: 'setCellOpening', wallId: 'ct', i: 1, j: 0, openingTypeId: 'ot_j_teste', flipHand: false, flipFacing: false, mark: 'J1', fit: 'cell', fundir: false });
    const pl = analisa(store.project);
    const sala = pl.pavimentos[0]!.ambientes[0]!;
    // 12 m² totais: uma célula sólida de 1×1,5 sai; a janela de 1×1,5 ilumina e ventila 0,5
    expect(sala.areaJanelas).toBeCloseTo(10.5, 6);
    expect(sala.areaVentilacao).toBeCloseTo(0.75, 6);
  });

  it('porta de vidro (glass e fullglass) conta a fração de vidro; porta cega não conta', () => {
    const cenario = (leafStyle: OpeningType['leafStyle'], width: number, height: number) => {
      const store = new ProjectStore(createEmptyProject('t'));
      const tipo: OpeningType = {
        id: 'ot_pv', kind: 'door', name: 'Porta', width, height, sill: 0, leaves: 1, plan: 'swing',
        frameMaterialId: 'mat_madeira', glassMaterialId: 'mat_vidro', closure: 'inherit', leafStyle,
      };
      store.exec({ type: 'upsertOpeningType', openingType: tipo });
      store.exec({ type: 'addWall', wall: makeWall({ id: 'w', typeId: 'wt_ext19', levelId: 'lv_0', a: { x: 4, y: 0 }, b: { x: 0, y: 0 }, height: 3 }) });
      store.exec({ type: 'addOpening', opening: { id: 'd', kind: 'door', typeId: 'ot_pv', hostId: 'w', offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
      store.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'Sala', number: '', point: { x: 2, y: 2 } }) });
      return plantaAnalisavel(store.project, { poligonos: { r: rect(0.1, 0.1, 3.9, 3.9) } }).pavimentos[0]!.ambientes[0]!;
    };
    const full = cenario('fullglass', 1, 2.1);
    expect(full.temJanelaExterior).toBe(true);
    expect(full.areaJanelas).toBeCloseTo(1.9176, 4); // (1−0,06) × (2,1−0,06)
    expect(full.areaVentilacao).toBeCloseTo(1.9176, 4);
    const glass = cenario('glass', 0.9, 2.1);
    expect(glass.areaJanelas).toBeCloseTo(1.246, 3); // (0,9−0,2) × (2,1−0,32)
    expect(glass.areaVentilacao).toBeCloseTo(1.246, 3);
    const cega = cenario('flush', 0.9, 2.1);
    expect(cega.temJanelaExterior).toBe(false);
    expect(cega.areaJanelas).toBe(0);
  });
});
