import { describe, expect, it } from 'vitest';
import {
  ProjectStore,
  createEmptyProject,
  duplicateViewCommand,
  makeWall,
  migrateProject,
  sectionInvertPatch,
  sectionMarkGeometry,
  sectionPath,
  sectionViewIssue,
  serializeProject,
  viewTransformCommands,
  type SectionView,
} from './index.ts';

const view = (patch: Partial<SectionView> = {}): SectionView => ({
  id: 'v1',
  name: 'Corte A',
  kind: 'section',
  a: { x: 0, y: 0 },
  b: { x: 8, y: 3 },
  vertices: [{ x: 4, y: 0 }, { x: 4, y: 3 }],
  depth: 5,
  ...patch,
});

describe('vista de corte segmentada: modelo e compatibilidade', () => {
  it('valida vértices finitos e trechos com comprimento mínimo', () => {
    expect(sectionViewIssue(view())).toBeNull();
    expect(sectionViewIssue(view({ vertices: [{ x: Number.NaN, y: 0 }] }))).toContain('finitos');
    expect(sectionViewIssue(view({ vertices: [{ x: 0, y: 0 }] }))).toContain('dois pontos distintos');
    expect(sectionViewIssue(view({ a: { x: 0, y: 0 }, b: { x: 0, y: 0 }, vertices: undefined }))).toContain('dois pontos distintos');
  });

  it('projeto antigo sem vértices abre igual e continua sem o campo ao salvar', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: { id: 'v1', name: 'Corte A', kind: 'section', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, depth: 5 } });
    const antigo = JSON.parse(serializeProject(store.project)) as { views: Array<Record<string, unknown>> };
    expect('vertices' in antigo.views[0]!).toBe(false);
    const lido = migrateProject(antigo);
    expect(lido.views[0]!.vertices).toBeUndefined();
    expect(JSON.parse(serializeProject(lido)).views[0]).toEqual(antigo.views[0]);
  });

  it('inverter, mover, copiar e criar dependente levam os vértices na ordem certa', () => {
    const v = view();
    expect(sectionInvertPatch(v).vertices).toEqual([{ x: 4, y: 3 }, { x: 4, y: 0 }]);
    expect(sectionInvertPatch(view({ vertices: undefined }))).toEqual({ a: v.b, b: v.a, refs: undefined });
    const p = createEmptyProject();
    p.views = [v];
    const moved = viewTransformCommands(p, ['v1'], { kind: 'translate', d: { x: 1, y: 2 } }, false);
    expect(moved[0]).toMatchObject({
      type: 'updateView',
      patch: { a: { x: 1, y: 2 }, b: { x: 9, y: 5 }, vertices: [{ x: 5, y: 2 }, { x: 5, y: 5 }] },
    });
    const copy = viewTransformCommands(p, ['v1'], { kind: 'translate', d: { x: 1, y: 2 } }, true);
    expect(copy[0]).toMatchObject({ type: 'addView', view: { vertices: [{ x: 5, y: 2 }, { x: 5, y: 5 }] } });
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addView', view: v });
    const dep = duplicateViewCommand(store.project, 'v1', { dependent: true, id: 'v2' });
    store.exec(dep);
    expect(store.project.views.find((x) => x.id === 'v2')!.vertices).toEqual(v.vertices);
  });

  it('o caminho medido junta as pontas (presas à parede) e os vértices intermediários', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 1, y: 2 }, b: { x: 7, y: 2 }, height: 3 }) });
    const v = view({ a: { x: 0, y: 0 }, b: { x: 8, y: 0 }, refs: { a: { wallId: 'w1', end: 'a' } } });
    expect(sectionPath(store.project, v)).toEqual([{ x: 1, y: 2 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 8, y: 0 }]);
  });
});

describe('marca de corte segmentada na planta', () => {
  it('traço segue o caminho, cabeças só nas pontas (tamanho atual de 70%) e marca nos vértices', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 8, y: 3 };
    const vertices = [{ x: 4, y: 0 }, { x: 4, y: 3 }];
    const g = sectionMarkGeometry(a, b, 'section', 'A', 0.1, undefined, false, undefined, vertices);
    expect(g.bubbles).toHaveLength(2);
    expect(g.arrows).toHaveLength(2);
    expect(g.labels.map((l) => l.text)).toEqual(['-', 'A', '-', 'A']);
    const flat = sectionMarkGeometry(a, b, 'section', 'A', 0.1);
    expect(g.bubbles[0]!.r).toBeCloseTo(flat.bubbles[0]!.r, 12);
    // Marca de mudança de direção nos dois vértices: traço curto centrado no vértice, na diagonal da dobra.
    for (const vtx of vertices) {
      const tick = g.segments.find(([p, q]) => {
        const cx = (p.x + q.x) / 2, cy = (p.y + q.y) / 2;
        return Math.abs(cx - vtx.x) < 1e-9 && Math.abs(cy - vtx.y) < 1e-9 && Math.abs(p.x - q.x) > 0.05 && Math.abs(p.y - q.y) > 0.05;
      });
      expect(tick).toBeDefined();
    }
    // Cabeças continuam nas pontas, não nos vértices.
    for (const bub of g.bubbles) expect(Math.min(Math.hypot(bub.at.x - a.x, bub.at.y - a.y), Math.hypot(bub.at.x - b.x, bub.at.y - b.y))).toBeLessThan(0.2);
  });
});
