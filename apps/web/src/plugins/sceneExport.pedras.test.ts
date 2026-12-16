/**
 * Pedras de esquadria — Peitoril de janela e Soleira de porta (Parte 6 / PLANO-0.2.9.md §3b).
 */
import { describe, expect, it } from 'vitest';
import {
  buildOpeningModel,
  buildOpeningPartsSchedule,
  buildOpeningStoneSchedule,
  contextoPedraDaAbertura,
  frameOfWall,
  openingGeometry,
  portasParaNorma,
  resolveLevel,
} from '@hestia/engine';
import {
  ProjectStore,
  SCHEMA_VERSION,
  createEmptyProject,
  makeFloor,
  makeWall,
  migrateProject,
  type Opening,
  type OpeningType,
} from '@hestia/model';

const opening = (o: Pick<Opening, 'id' | 'kind' | 'typeId' | 'hostId' | 'offset'>): Opening => ({
  ...o,
  flipHand: false,
  flipFacing: false,
  sillOverride: null,
  mark: '',
});
import { ModelScene, openingPieces } from '@hestia/render';
import { buildSceneContent } from './sceneExport.ts';
import { completarMapasDaBiblioteca } from '../render/integracao/complementosTextura.ts';
import { idTexturaProcedural } from './sceneTexturas.ts';

function casaDoisAmbientes() {
  const s = new ProjectStore(createEmptyProject('pedras-029'));
  // Perímetro 8 x 4 m e parede divisória no meio (x = 4), dividindo ambiente A (x: 0..4) e B (x: 4..8)
  const wSul = makeWall({ id: 'w_sul', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 8, y: 0 }, height: 2.8 });
  const wNorte = makeWall({ id: 'w_nor', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 8, y: 4 }, b: { x: 0, y: 4 }, height: 2.8 });
  const wOeste = makeWall({ id: 'w_oes', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 4 }, b: { x: 0, y: 0 }, height: 2.8 });
  const wLeste = makeWall({ id: 'w_les', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 8, y: 0 }, b: { x: 8, y: 4 }, height: 2.8 });
  const wDiv = makeWall({ id: 'w_div', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 4, y: 0 }, b: { x: 4, y: 4 }, height: 2.8 });
  for (const wall of [wSul, wNorte, wOeste, wLeste, wDiv]) s.exec({ type: 'addWall', wall });

  const floorIds = Object.keys(s.project.floorTypes);
  const ftA = floorIds[0]!;
  const ftB = floorIds.find((id) => s.project.floorTypes[id]?.layers[0]?.materialId !== s.project.floorTypes[ftA]?.layers[0]?.materialId) ?? floorIds[1]!;

  s.exec({
    type: 'addFloor',
    floor: makeFloor({
      id: 'fl_a',
      typeId: ftA,
      levelId: 'lv_0',
      boundary: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }],
    }),
  });
  s.exec({
    type: 'addFloor',
    floor: makeFloor({
      id: 'fl_b',
      typeId: ftB,
      levelId: 'lv_0',
      boundary: [{ x: 4, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 4 }, { x: 4, y: 4 }],
    }),
  });

  // Janela externa na parede sul e janela interna na divisória
  const jExt = opening({ id: 'j_ext', kind: 'window', typeId: 'ot_j120', hostId: 'w_sul', offset: 2 });
  const jInt = opening({ id: 'j_int', kind: 'window', typeId: 'ot_j120', hostId: 'w_div', offset: 2 });
  // Porta externa na parede sul e porta interna na divisória (troca de piso)
  const pExt = opening({ id: 'p_ext', kind: 'door', typeId: 'ot_p90', hostId: 'w_sul', offset: 6 });
  const pIntDiff = opening({ id: 'p_int_diff', kind: 'door', typeId: 'ot_p90', hostId: 'w_div', offset: 1 });
  for (const op of [jExt, jInt, pExt, pIntDiff]) s.exec({ type: 'addOpening', opening: op });
  return s;
}

describe('Parte 6: pedras de esquadria (peitoril e soleira)', () => {
  it('migração 35 -> 36 preserva janelas antigas sem peitoril e soleiras legadas (batente + degrau + sempre)', () => {
    const base = createEmptyProject('v35');
    const raw = structuredClone(base) as unknown as Record<string, unknown>;
    raw.schemaVersion = 35;
    const rawOts = raw.openingTypes as Record<string, OpeningType>;
    delete rawOts.ot_j120!.sillBoard;
    rawOts.ot_p90!.threshold = { thickness: 0.015, materialId: 'mat_concreto' };

    const mig = migrateProject(raw);
    expect(mig.schemaVersion).toBe(SCHEMA_VERSION);
    expect(mig.openingTypes.ot_j120!.sillBoard).toBeUndefined();
    expect(mig.openingTypes.ot_p90!.threshold).toEqual({
      thickness: 0.015,
      materialId: 'mat_concreto',
      overhang: 0,
      depthMode: 'frame',
      flush: false,
      autoRule: 'always',
    });
  });

  it('janela externa recebe peitoril com profundidade da parede, orelhas e material PBR; janela interna não (com override)', () => {
    const s = casaDoisAmbientes();
    const p = s.project;

    const fSul = frameOfWall(p, 'w_sul')!;
    const fDiv = frameOfWall(p, 'w_div')!;
    const oExt = p.elements.j_ext as Opening;
    const oInt = p.elements.j_int as Opening;

    expect(contextoPedraDaAbertura(p, oExt, fSul)).toEqual({ externa: true, trocaPiso: false });
    expect(contextoPedraDaAbertura(p, oInt, fDiv).externa).toBe(false);

    const mExt = buildOpeningModel(p, oExt, openingGeometry(p, oExt, fSul), fSul);
    const sbExt = mExt.parts.find((x) => x.role === 'sillBoard');
    expect(sbExt).toBeDefined();
    expect(sbExt?.material).toBe('concrete');
    expect(sbExt?.materialId).toBe('mat_granito_sao_gabriel');
    expect(sbExt!.box.t1 - sbExt!.box.t0).toBeCloseTo(1.2 + 0.06, 6);
    expect(sbExt!.box.s1 - sbExt!.box.s0).toBeCloseTo(fSul.thickness + 0.05, 6);

    const mInt = buildOpeningModel(p, oInt, openingGeometry(p, oInt, fDiv), fDiv);
    expect(mInt.parts.find((x) => x.role === 'sillBoard')).toBeUndefined();

    // Override explícito: desliga externa e liga interna
    s.exec({ type: 'updateElements', ids: ['j_ext'], patch: { sillStoneEnabled: false } });
    s.exec({ type: 'updateElements', ids: ['j_int'], patch: { sillStoneEnabled: true } });
    const oExtOff = s.project.elements.j_ext as Opening;
    const oIntOn = s.project.elements.j_int as Opening;
    expect(buildOpeningModel(s.project, oExtOff, openingGeometry(s.project, oExtOff, fSul), fSul).parts.find((x) => x.role === 'sillBoard')).toBeUndefined();
    expect(buildOpeningModel(s.project, oIntOn, openingGeometry(s.project, oIntOn, fDiv), fDiv).parts.find((x) => x.role === 'sillBoard')).toBeDefined();
  });

  it('soleira automática em porta externa ou entre pisos distintos; ausente no mesmo piso; embutida zera degrau', () => {
    const s = casaDoisAmbientes();
    const fSul = frameOfWall(s.project, 'w_sul')!;
    const fDiv = frameOfWall(s.project, 'w_div')!;

    const pExt = s.project.elements.p_ext as Opening;
    const pDiff = s.project.elements.p_int_diff as Opening;
    expect(contextoPedraDaAbertura(s.project, pExt, fSul).externa).toBe(true);
    expect(contextoPedraDaAbertura(s.project, pDiff, fDiv)).toEqual({ externa: false, trocaPiso: true });

    const solExt = buildOpeningModel(s.project, pExt, openingGeometry(s.project, pExt, fSul), fSul).parts.find((x) => x.role === 'threshold');
    const solDiff = buildOpeningModel(s.project, pDiff, openingGeometry(s.project, pDiff, fDiv), fDiv).parts.find((x) => x.role === 'threshold');
    expect(solExt?.material).toBe('concrete');
    expect(solExt?.materialId).toBe('mat_granito_sao_gabriel');
    expect(solExt?.box.z1).toBeCloseTo(0.002, 9);
    expect(solExt?.box.z0).toBeCloseTo(-0.018, 9);
    expect(solExt!.box.s1 - solExt!.box.s0).toBeCloseTo(fSul.thickness + 0.004, 6);
    expect(solDiff).toBeDefined();
    expect(portasParaNorma(s.project).every((n) => n.soleiraMm === 0)).toBe(true);

    // Mesma paginação de piso dos dois lados => sem soleira automática
    s.exec({ type: 'updateElements', ids: ['fl_b'], patch: { typeId: (s.project.elements.fl_a as { typeId: string }).typeId } });
    const pSame = s.project.elements.p_int_diff as Opening;
    expect(contextoPedraDaAbertura(s.project, pSame, fDiv)).toEqual({ externa: false, trocaPiso: false });
    expect(buildOpeningModel(s.project, pSame, openingGeometry(s.project, pSame, fDiv), fDiv).parts.find((x) => x.role === 'threshold')).toBeUndefined();

    // Override na instância liga mesmo com piso igual
    s.exec({ type: 'updateElements', ids: ['p_int_diff'], patch: { thresholdEnabled: true } });
    const pForced = s.project.elements.p_int_diff as Opening;
    expect(buildOpeningModel(s.project, pForced, openingGeometry(s.project, pForced, fDiv), fDiv).parts.find((x) => x.role === 'threshold')).toBeDefined();
  });

  it('3D + sceneExport + quantitativos separam peitoril e soleira com PBR Granite002A', () => {
    const s = casaDoisAmbientes();
    const lv = resolveLevel(s.project, 'lv_0');
    const ms = new ModelScene({ instanciar: false });
    ms.update(s.project, [lv], { edges: false, shadows: false, dark: false });
    const bruto = buildSceneContent(s.project, ms.scene);
    const completo = completarMapasDaBiblioteca(bruto, s.project, { catalogo: null, base: '', locais: true });

    const granito = completo.materials.find((m) => m.id === 'mat_granito_sao_gabriel');
    expect(granito).toBeDefined();
    expect(granito?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Granite002A'))).toBe(true);
    expect(granito?.textures?.some((t) => t.textureId === idTexturaProcedural('basica:Granite002A_NormalGL'))).toBe(true);

    const stoneRows = buildOpeningStoneSchedule(s.project);
    const peitoris = stoneRows.filter((r) => r.kind === 'sillBoard');
    const soleiras = stoneRows.filter((r) => r.kind === 'threshold');
    expect(peitoris).toHaveLength(1);
    expect(peitoris[0]?.count).toBe(1); // só janela externa (j_ext), j_int interna fica fora
    expect(soleiras).toHaveLength(1);
    expect(soleiras[0]?.count).toBe(2); // p_ext + p_int_diff

    const partsRows = buildOpeningPartsSchedule(s.project);
    const jRow = partsRows.find((r) => r.typeId === 'ot_j120')!;
    const pRow = partsRows.find((r) => r.typeId === 'ot_p90')!;
    expect(jRow.totalSillBoardLength).toBeGreaterThan(1.2);
    expect(jRow.totalThresholdLength).toBe(0);
    expect(pRow.totalThresholdLength).toBeGreaterThan(1.8);
    expect(pRow.totalSillBoardLength).toBe(0);

    // openingPieces também entrega o material PBR no 3D
    const fSul = frameOfWall(s.project, 'w_sul')!;
    const oExt = s.project.elements.j_ext as Opening;
    const pieces = openingPieces(s.project, oExt, openingGeometry(s.project, oExt, fSul), fSul, 2.8, false);
    expect(pieces.find((pc) => pc.role === 'sillBoard')?.materialId).toBe('mat_granito_sao_gabriel');
    ms.dispose();
  });
});
