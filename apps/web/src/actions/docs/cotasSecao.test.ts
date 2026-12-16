import { describe, expect, it } from 'vitest';
import { createActionRegistry, type ActionContext, type ActionResult, type ProjectSnapshot } from '@hestia/action-api';
import { ProjectStore, createEmptyProject, makeLevel, makeWall, sectionAnnotationsOf, type Command } from '@hestia/model';
import { docsActions } from './index.ts';

/** D-12: a ação de cotas verticais da vista de corte/elevação grava as cotas na própria vista e substitui as antigas. */

function cenario(): { store: ProjectStore; registry: ReturnType<typeof createActionRegistry>; ctx: () => ActionContext } {
  const store = new ProjectStore(createEmptyProject());
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_1', name: 'Superior', elevation: 3 }) });
  store.exec({ type: 'addWall', wall: makeWall({ id: 'w0', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 3 }) });
  store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 3 }) });
  store.exec({ type: 'addOpening', opening: { id: 'p1', kind: 'door', typeId: 'ot_p90', hostId: 'w0', offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  store.exec({ type: 'addOpening', opening: { id: 'j1', kind: 'window', typeId: 'ot_j120', hostId: 'w1', offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  store.exec({ type: 'addView', view: { id: 'corte', name: 'Corte', kind: 'section', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, depth: 2 } });
  const registry = createActionRegistry(docsActions);
  let next = 0;
  return {
    store,
    registry,
    ctx: (): ActionContext => ({
      sessionId: 'teste',
      pluginId: null,
      rev: store.version,
      read: () => structuredClone(store.project) as unknown as ProjectSnapshot,
      newId: (prefix) => `${prefix}_${++next}`,
    }),
  };
}

function aplicar(store: ProjectStore, r: ActionResult): void {
  for (const c of r.commands ?? []) store.exec(c as Command);
}

describe('cotas.secao', () => {
  it('gera cadeias verticais na vista de corte (não no nível) e aceita opções configuráveis', async () => {
    const c = cenario();
    const r = await c.registry.run('cotas.secao', { sectionId: 'corte', levelId: 'lv_0', lado: 'esquerda', vaos: false }, c.ctx());
    const comandos = r.commands ?? [];
    expect(comandos.length).toBe(1);
    expect(comandos[0]).toMatchObject({ type: 'addDimension', levelId: 'lv_0', sectionId: 'corte' });
    aplicar(c.store, r);
    expect(c.store.project.levels[0]!.dimensions ?? []).toHaveLength(0);
    const dimensoes = sectionAnnotationsOf(c.store.project.views.find((v) => v.id === 'corte')).dimensions;
    expect(dimensoes).toHaveLength(1);
    expect(dimensoes[0]!.id).toBe('auto-sec-corte-esquerda-niveis-0');
  });

  it('gerar de novo substitui só as automáticas da vista e recusa vista inexistente', async () => {
    const c = cenario();
    const primeiro = await c.registry.run('cotas.secao', { sectionId: 'corte' }, c.ctx());
    aplicar(c.store, primeiro);
    const antes = sectionAnnotationsOf(c.store.project.views.find((v) => v.id === 'corte')).dimensions.length;
    expect(antes).toBeGreaterThan(0);
    // Uma cota manual da vista precisa sobreviver.
    c.store.exec({ type: 'addDimension', levelId: 'lv_0', sectionId: 'corte', dimension: { id: 'manual', a: { x: 0, y: 0 }, b: { x: 0, y: 1 }, offset: 0.5 } });
    const segundo = await c.registry.run('cotas.secao', { sectionId: 'corte', niveis: false }, c.ctx());
    const tipos = (segundo.commands ?? []).map((x) => (x as { type: string }).type);
    expect(tipos.filter((t) => t === 'removeDimension')).toHaveLength(antes);
    expect(tipos.includes('addDimension')).toBe(true);
    aplicar(c.store, segundo);
    const ids = sectionAnnotationsOf(c.store.project.views.find((v) => v.id === 'corte')).dimensions.map((d) => d.id);
    expect(ids).toContain('manual');
    expect(ids.some((id) => id.includes('-vaos-'))).toBe(true);
    let falhou = false;
    try {
      await c.registry.run('cotas.secao', { sectionId: 'nao' }, c.ctx());
    } catch {
      falhou = true;
    }
    expect(falhou).toBe(true);
  });

  it('a ação de planta aceita contornos e cadeias internas', async () => {
    const c = cenario();
    const r = await c.registry.run('cotas.automaticas', { levelId: 'lv_0', lados: 'sul', contornos: false, internas: true }, c.ctx());
    expect((r.commands ?? []).length).toBeGreaterThan(0);
  });
});
