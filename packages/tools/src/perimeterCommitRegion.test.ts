import { describe, expect, it } from 'vitest';
import type { SketchDraft } from '@hestia/geom';
import { FILLED_REGION_TYPE_MASK, DEFAULT_AREA_GRAPHICS, ProjectStore, createEmptyProject, detailRegionArea, locateDetailRegion, type Command } from '@hestia/model';
import { addSegs, newDraft, type NewSeg } from './perimeterSession.ts';
import { commitPerimeter, draftFromRegion } from './perimeterCommit.ts';
import type { CommitPerimeterResult } from './perimeterCommitTypes.ts';
import { regionContains } from './annotationPick.ts';

const rectSegs = (x0: number, y0: number, x1: number, y1: number): NewSeg[] => [
  { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
  { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
  { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
  { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
];
const draftOf = (segs: NewSeg[]): SketchDraft => addSegs(newDraft('filledRegion'), segs);
const ok = (r: CommitPerimeterResult): Extract<CommitPerimeterResult, { ok: true }> => {
  if (!r.ok) throw new Error(`recusado: ${r.message}`);
  return r;
};
const apply = (s: ProjectStore, r: CommitPerimeterResult): void => {
  for (const c of ok(r).commands) s.exec(c);
};
const LV = 'lv_0';

describe('Região preenchida pelo perímetro (commitRegion)', () => {
  it('cria no nível com tipo padrão, na frente, sem furos', () => {
    const store = new ProjectStore(createEmptyProject());
    const r = ok(commitPerimeter(store.project, draftOf(rectSegs(0, 0, 4, 3)), { levelId: LV }));
    const cmd = r.commands[0] as Extract<Command, { type: 'addDetailRegion' }>;
    expect(cmd.type).toBe('addDetailRegion');
    expect(cmd.levelId).toBe(LV);
    expect(cmd.planId).toBeUndefined();
    expect(cmd.item.typeId).toBe('frt_solida');
    expect(cmd.item.holes).toBeUndefined();
    expect(cmd.item.position).toBeUndefined();
    apply(store, r);
    const at = locateDetailRegion(store.project, r.id);
    expect(at?.levelId).toBe(LV);
    expect(detailRegionArea(at!.region)).toBeCloseTo(12, 6);
  });

  it('contorno dentro de contorno vira furo e a área desconta o furo', () => {
    const store = new ProjectStore(createEmptyProject());
    const d = draftOf([...rectSegs(0, 0, 10, 10), ...rectSegs(3, 3, 6, 6)]);
    const r = ok(commitPerimeter(store.project, d, { levelId: LV, typeId: FILLED_REGION_TYPE_MASK, position: 'back' }));
    apply(store, r);
    const reg = locateDetailRegion(store.project, r.id)!.region;
    expect(reg.holes).toHaveLength(1);
    expect(reg.typeId).toBe(FILLED_REGION_TYPE_MASK);
    expect(reg.position).toBe('back');
    expect(detailRegionArea(reg)).toBeCloseTo(100 - 9, 6);
    // dentro do furo não é da região; fora do furo, é
    expect(regionContains(reg, { x: 4, y: 4 })).toBe(false);
    expect(regionContains(reg, { x: 1, y: 1 })).toBe(true);
  });

  it('tipo inexistente cai no padrão; nasce na planta de área quando pedida', () => {
    const store = new ProjectStore(createEmptyProject());
    const r = ok(commitPerimeter(store.project, draftOf(rectSegs(0, 0, 2, 2)), { levelId: LV, typeId: 'nao_existe', planId: 'ap_x' }));
    const cmd = r.commands[0] as Extract<Command, { type: 'addDetailRegion' }>;
    expect(cmd.item.typeId).toBe('frt_solida');
    expect(cmd.planId).toBe('ap_x');
  });

  it('recusa sem nível e contorno aberto', () => {
    const p = createEmptyProject();
    expect(commitPerimeter(p, draftOf(rectSegs(0, 0, 2, 2)), {}).ok).toBe(false);
    expect(commitPerimeter(p, draftOf(rectSegs(0, 0, 2, 2).slice(0, 3)), { levelId: LV }).ok).toBe(false);
  });

  it('editar perímetro troca contorno e furos e mantém id, tipo e posição', () => {
    const store = new ProjectStore(createEmptyProject());
    const created = ok(commitPerimeter(store.project, draftOf([...rectSegs(0, 0, 10, 10), ...rectSegs(3, 3, 6, 6)]), { levelId: LV, typeId: 'frt_grama', position: 'back' }));
    apply(store, created);
    const d = draftFromRegion(store.project, created.id)!;
    expect(d.target).toBe('filledRegion');
    expect(d.editing).toBe(created.id);
    expect(d.segs).toHaveLength(8);
    // remove as linhas do furo: a região fica sem furos
    const semFuro: SketchDraft = { ...d, segs: d.segs.filter((s) => !s.id.includes(':h')) };
    const edited = ok(commitPerimeter(store.project, semFuro, { levelId: LV }));
    expect(edited.id).toBe(created.id);
    apply(store, edited);
    const reg = locateDetailRegion(store.project, created.id)!.region;
    expect(reg.holes).toBeUndefined();
    expect(reg.typeId).toBe('frt_grama');
    expect(reg.position).toBe('back');
    expect(detailRegionArea(reg)).toBeCloseTo(100, 6);
  });

  it('editar uma região que não existe é recusado; rascunho de id desconhecido é null', () => {
    const p = createEmptyProject();
    expect(draftFromRegion(p, 'dr_nao')).toBeNull();
    const d: SketchDraft = { ...draftOf(rectSegs(0, 0, 2, 2)), editing: 'dr_nao' };
    expect(commitPerimeter(p, d, { levelId: LV }).ok).toBe(false);
  });

  it('a região de uma planta de área é achada e editada na própria planta', () => {
    const store = new ProjectStore(createEmptyProject());
    const lv = store.project.levels[0]!.id;
    store.exec({ type: 'addAreaPlan', plan: { id: 'ap_1', name: 'A', levelId: lv, scale: 50, graphics: DEFAULT_AREA_GRAPHICS, tags: [] } } as unknown as Command);
    const created = ok(commitPerimeter(store.project, draftOf(rectSegs(0, 0, 5, 5)), { levelId: lv, planId: 'ap_1' }));
    apply(store, created);
    const at = locateDetailRegion(store.project, created.id)!;
    expect(at.planId).toBe('ap_1');
    expect(store.project.levels[0]!.detailRegions ?? []).toHaveLength(0);
    const edited = ok(commitPerimeter(store.project, draftFromRegion(store.project, created.id)!, { levelId: lv }));
    const cmd = edited.commands[0] as Extract<Command, { type: 'updateDetailRegion' }>;
    expect(cmd.planId).toBe('ap_1');
  });
});
