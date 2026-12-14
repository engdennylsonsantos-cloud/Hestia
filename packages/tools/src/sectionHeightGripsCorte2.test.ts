import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from '@hestia/geom';
import { generateStraightRun, riserCountOf, type SectionResult } from '@hestia/engine';
import {
  ProjectStore,
  createEmptyProject,
  defaultRampTypeId,
  defaultStairTypeId,
  isRamp,
  isStair,
  makeLevel,
  makeRamp,
  makeRoof,
  makeStair,
  makeWall,
  rampBaseZ,
  rampTopZ,
  stairBaseZ,
  type Id,
  type Project,
  type StairRun,
} from '@hestia/model';
import { cotaComSnapNoCorte, sectionHeightCommand, sectionHeightGrips, type SectionHeightGrip } from './sectionHeightGrips.ts';

/** Retângulo em (t, z). */
const rect = (t0: number, z0: number, t1: number, z1: number): MultiPolygon => [[[{ x: t0, y: z0 }, { x: t1, y: z0 }, { x: t1, y: z1 }, { x: t0, y: z1 }]]];

interface Peca { id: Id; campo: 'stairId' | 'rampId' | 'roofId' | 'wallId'; t0: number; z0: number; t1: number; z1: number }

/** Resultado sintético com as peças pedidas (o dono em `parts`, como o motor entrega). */
function resultado(pecas: readonly Peca[], edges: Array<{ roofId: Id; kind: 'ridge' | 'eave'; a: { x: number; y: number }; b: { x: number; y: number } }> = []): SectionResult {
  return {
    length: 10,
    zMin: 0,
    zMax: 8,
    cut: pecas.map((p) => ({
      materialId: 'mat_concreto',
      polygons: rect(p.t0, p.z0, p.t1, p.z1),
      sources: [{ [p.campo]: p.id } as never],
      parts: [{ origin: { [p.campo]: p.id } as never, polygons: rect(p.t0, p.z0, p.t1, p.z1) }],
    })),
    silhouette: [],
    beyond: [],
    openings: [],
    membranes: [],
    levels: [],
    roofEdges: edges.map((e) => ({ ...e, depth: 0 })),
  } as unknown as SectionResult;
}

/** Lance reto gerado pela ferramenta (16 espelhos, piso 0,28 m, largura 1 m); o de cima é o nível lv_1 (3 m). */
function lanceReta(risers: number, tread = 0.28): StairRun {
  const sketch = generateStraightRun({ start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, width: 1, risers, tread });
  return { id: 'run1', kind: 'run', generatedBy: 'straight', ...sketch };
}

/** Rampa reta de duas linhas de espelho, 6 m de comprimento horizontal. */
function rampaReta(): StairRun {
  const sketch = generateStraightRun({ start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, width: 1.2, risers: 2, tread: 6 });
  return { id: 'rampRun', kind: 'run', ...sketch };
}

function ambiente(): { store: ProjectStore; p: Project } {
  const store = new ProjectStore(createEmptyProject());
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_meio', name: 'Meio', elevation: 1 }) });
  store.exec({ type: 'addStair', stair: makeStair({ id: 'st1', typeId: defaultStairTypeId, levelId: 'lv_0', topLevelId: 'lv_1', height: 3, components: [lanceReta(16)] }) });
  store.exec({ type: 'addRamp', ramp: makeRamp({ id: 'rp1', typeId: defaultRampTypeId, levelId: 'lv_0', topLevelId: 'lv_1', height: 3, inputMode: 'slope', slopeTarget: 1 / 12, components: [rampaReta()] }) });
  store.exec({ type: 'addRoof', roof: makeRoof({ id: 'r1', typeId: 'rt_ceramica', levelId: 'lv_1', boundary: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 0, y: 8 }], shape: 'gable', slopePercent: 30, heightOffset: 0 }) });
  return { store, p: store.project };
}

const alca = (grips: readonly SectionHeightGrip[], id: Id, kind: SectionHeightGrip['kind']): SectionHeightGrip => grips.find((g) => g.id === id && g.kind === kind)!;

describe('alças de escada e rampa no corte/elevação', () => {
  it('topo da escada arrastado recalcula o nº de degraus pela regra do painel e desfaz em um passo', () => {
    const { store, p } = ambiente();
    const antes = riserCountOf(store.project.elements.st1 as never);
    const grips = sectionHeightGrips(p, resultado([{ id: 'st1', campo: 'stairId', t0: 0, z0: 0, t1: 3, z1: 3 }]), ['st1']);
    const top = alca(grips, 'st1', 'top');
    const r = sectionHeightCommand(p, top, 3.2);
    expect(r.reason).toBe('ok');
    expect(r.command).toMatchObject({ type: 'updateElements', ids: ['st1'], patch: { topOffset: 0.2 } });
    const patch = (r.command as { patch: { components?: unknown[] } }).patch;
    expect(Array.isArray(patch.components)).toBe(true);
    store.exec(r.command!);
    expect(stairBaseZ(store.project, store.project.elements.st1 as never)).toBeCloseTo(0, 9);
    expect(riserCountOf(store.project.elements.st1 as never)).toBe(18);
    expect(riserCountOf(store.project.elements.st1 as never)).toBeGreaterThan(antes);
    store.undo();
    expect(riserCountOf(store.project.elements.st1 as never)).toBe(antes);
    expect((store.project.elements.st1 as { topOffset: number }).topOffset).toBe(0);
  });

  it('base da escada faz snap ao nível e grava o nível, com o valor redondo fora dele', () => {
    const { store, p } = ambiente();
    const grips = sectionHeightGrips(p, resultado([{ id: 'st1', campo: 'stairId', t0: 0, z0: 0, t1: 3, z1: 3 }]), ['st1']);
    const base = alca(grips, 'st1', 'base');
    // 0,97 m encosta no nível de 1 m (a tolerância é a mesma do arraste: `cotaComSnapNoCorte`).
    expect(cotaComSnapNoCorte(p, 0.97, 0.05)).toBe(1);
    expect(sectionHeightCommand(p, base, cotaComSnapNoCorte(p, 0.97, 0.05)).command).toMatchObject({ patch: { levelId: 'lv_meio', baseOffset: 0 } });
    const fora = sectionHeightCommand(p, base, cotaComSnapNoCorte(p, 0.52, 0.05));
    expect(fora.command).toMatchObject({ patch: { baseOffset: 0.5 } });
    store.exec(fora.command!);
    expect(stairBaseZ(store.project, store.project.elements.st1 as never)).toBeCloseTo(0.5, 9);
  });

  it('topo da rampa recalcula a inclinação, avisa acima do limite do tipo e desfaz', () => {
    const { store, p } = ambiente();
    const grips = sectionHeightGrips(p, resultado([{ id: 'rp1', campo: 'rampId', t0: 0, z0: 0, t1: 6, z1: 3 }]), ['rp1']);
    const top = alca(grips, 'rp1', 'top');
    const r = sectionHeightCommand(p, top, 2.9);
    expect(r.reason).toBe('ok');
    expect(r.notice).toMatchObject({ code: 'ramp-over-slope', max: 1 / 12 });
    expect(r.notice!.slope).toBeCloseTo(2.9 / 6, 6);
    expect((r.command as { patch: { slopeTarget: number } }).patch.slopeTarget).toBeCloseTo(2.9 / 6, 6);
    store.exec(r.command!);
    expect(rampTopZ(store.project, store.project.elements.rp1 as never)).toBeCloseTo(2.9, 9);
    expect((store.project.elements.rp1 as { slopeTarget: number }).slopeTarget).toBeCloseTo(2.9 / 6, 6);
    store.undo();
    expect(rampTopZ(store.project, store.project.elements.rp1 as never)).toBeCloseTo(3, 9);
    expect((store.project.elements.rp1 as { slopeTarget: number }).slopeTarget).toBeCloseTo(1 / 12, 6);
  });

  it('rampa dentro do limite não avisa e a inclinação continua derivada do desnível', () => {
    const { p } = ambiente();
    const grips = sectionHeightGrips(p, resultado([{ id: 'rp1', campo: 'rampId', t0: 0, z0: 0, t1: 6, z1: 3 }]), ['rp1']);
    const r = sectionHeightCommand(p, alca(grips, 'rp1', 'top'), 0.4);
    expect(r.reason).toBe('ok');
    expect(r.notice).toBeUndefined();
    expect((r.command as { patch: { slopeTarget: number } }).patch.slopeTarget).toBeCloseTo(0.4 / 6, 6);
    expect(rampBaseZ(p, p.elements.rp1 as never)).toBeCloseTo(0, 9);
  });

  it('escada e rampa com topo em nível continuam editáveis pelo deslocamento, como no painel', () => {
    const { p } = ambiente();
    const grips = sectionHeightGrips(p, resultado([
      { id: 'st1', campo: 'stairId', t0: 0, z0: 0, t1: 3, z1: 3 },
      { id: 'rp1', campo: 'rampId', t0: 4, z0: 0, t1: 8, z1: 3 },
    ]), ['st1', 'rp1']);
    // O painel edita o deslocamento do topo mesmo com nível: a alça não recusa (não é vínculo travado).
    expect(sectionHeightCommand(p, alca(grips, 'st1', 'top'), 3.1).command).toMatchObject({ patch: { topOffset: 0.1 } });
    expect(sectionHeightCommand(p, alca(grips, 'rp1', 'top'), 3.1).command).toMatchObject({ patch: { topOffset: 0.1 } });
    expect(isStair(p.elements.st1)).toBe(true);
    expect(isRamp(p.elements.rp1)).toBe(true);
  });

  it('parede com topo vinculado recusa (locked) e não devolve comando', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, height: 2.8, topLevelId: 'lv_1' }) });
    const grips = sectionHeightGrips(store.project, resultado([{ id: 'w1', campo: 'wallId', t0: 0, z0: 0, t1: 6, z1: 3 }]), ['w1']);
    expect(sectionHeightCommand(store.project, alca(grips, 'w1', 'top'), 4)).toEqual({ command: null, z: 4, reason: 'locked' });
  });
});

describe('alças do telhado: cumeeira e beiral no perfil cortado', () => {
  const edges = [
    { roofId: 'r1', kind: 'eave' as const, a: { x: 0, y: 3 }, b: { x: 3, y: 3 } },
    { roofId: 'r1', kind: 'ridge' as const, a: { x: 4, y: 4.6 }, b: { x: 4, y: 4.6 } },
  ];

  it('cumeeira arrastada muda a inclinação (a altura do painel) e o beiral muda a cota do painel', () => {
    const { store, p } = ambiente();
    const grips = sectionHeightGrips(p, resultado([{ id: 'r1', campo: 'roofId', t0: 0, z0: 3, t1: 8, z1: 4.6 }], edges), ['r1']);
    expect(grips.map((g) => g.kind)).toEqual(['roof-eave', 'roof-ridge', 'roof-slope']);
    const cumeeira = sectionHeightCommand(p, alca(grips, 'r1', 'roof-ridge'), 5);
    expect(cumeeira.command).toMatchObject({ type: 'updateElements', patch: { slopePercent: 80 } });
    const beiral = sectionHeightCommand(p, alca(grips, 'r1', 'roof-eave'), 3.2);
    expect(beiral.command).toMatchObject({ type: 'updateElements', patch: { heightOffset: 0.2 } });
    store.exec(beiral.command!);
    expect((store.project.elements.r1 as { heightOffset: number }).heightOffset).toBeCloseTo(0.2, 9);
  });

  it('cumeeira fora das formas de uma/duas/quatro águas recusa com motivo (mesma trava do painel)', () => {
    const { store } = ambiente();
    store.exec({ type: 'updateElements', ids: ['r1'], patch: { shape: 'free' } });
    const grips = sectionHeightGrips(store.project, resultado([{ id: 'r1', campo: 'roofId', t0: 0, z0: 3, t1: 8, z1: 4.6 }], edges), ['r1']);
    expect(sectionHeightCommand(store.project, alca(grips, 'r1', 'roof-ridge'), 5)).toEqual({ command: null, z: 5, reason: 'roof-shape' });
    expect(sectionHeightCommand(store.project, alca(grips, 'r1', 'roof-eave'), 3.1).command).not.toBeNull();
  });
});
