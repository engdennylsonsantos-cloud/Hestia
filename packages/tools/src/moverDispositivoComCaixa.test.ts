import { describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, isComponent, type Component, type Id } from '@hestia/model';
import { makeEnv, P, tool } from './testEnv.ts';

/*
 * Ficha M51: mover o ponto elétrico leva a caixa junto (e os outros dispositivos da mesma caixa) e mover a caixa leva os
 * dispositivos dela, no MESMO passo de desfazer. A caixa é física e o vínculo é `Component.caixaId`; o arrasto de
 * componentes (`ArrastoComponentes`) continua sendo o mesmo do Selecionar e do Mover.
 */

type Ctx = ReturnType<typeof makeEnv>;

function ambiente(): Ctx {
  return makeEnv();
}

/** Instância de família da biblioteca no nível 0 (a família entra no projeto). */
function colocar(ctx: Ctx, familia: string, id: string, x: number, y: number): void {
  const f = familiaDaBiblioteca(familia);
  if (!f) throw new Error(`família ausente: ${familia}`);
  if (!ctx.store.project.componentFamilies?.[familia]) ctx.store.exec({ type: 'upsertFamily', family: structuredClone(f) });
  ctx.store.exec({
    type: 'addComponent',
    component: { id, kind: 'component', familyId: familia, typeId: f.tipoPadrao ?? f.tipos[0]?.id ?? null, levelId: 'lv_0', x, y, z: 0, rotation: 0, mirrored: false, values: {}, mark: id } as unknown as Component,
  });
}

function porNaCaixa(ctx: Ctx, dispositivoId: Id, caixaId: Id): void {
  ctx.store.exec({ type: 'setCaixaDoDispositivo', dispositivoId, caixaId });
}

function pose(ctx: Ctx, id: Id): { x: number; y: number } {
  const c = ctx.store.project.elements[id];
  if (!isComponent(c)) throw new Error('não é componente: ' + id);
  return { x: c.x, y: c.y };
}

/** A caixa cx com a tomada d1 e o interruptor d2 dentro dela; devolve os ids. */
function cenaComCaixa(ctx: Ctx): Id[] {
  colocar(ctx, 'fam_caixa_4x4', 'cx', 1, 1);
  colocar(ctx, 'fam_tomada_2p_t', 'd1', 1, 1);
  colocar(ctx, 'fam_interruptor_simples', 'd2', 1.08, 1);
  porNaCaixa(ctx, 'd1', 'cx');
  porNaCaixa(ctx, 'd2', 'cx');
  return ['cx', 'd1', 'd2'];
}

/** Deslocamento de cada id em relação à pose guardada em `antes`. */
function deslocamentos(ctx: Ctx, antes: Map<Id, { x: number; y: number }>, ids: readonly Id[]): Map<Id, { x: number; y: number }> {
  const out = new Map<Id, { x: number; y: number }>();
  for (const id of ids) {
    const p = pose(ctx, id);
    const a = antes.get(id)!;
    out.set(id, { x: p.x - a.x, y: p.y - a.y });
  }
  return out;
}

function guardar(ctx: Ctx, ids: readonly Id[]): Map<Id, { x: number; y: number }> {
  return new Map(ids.map((id) => [id, { ...pose(ctx, id) }]));
}

describe('Mover leva o dispositivo, a caixa e os outros dispositivos da caixa', () => {
  it('com a tomada selecionada, a caixa e o interruptor da mesma caixa andam juntos e um Ctrl+Z volta os três', () => {
    const ctx = ambiente();
    const ids = cenaComCaixa(ctx);
    const antes = guardar(ctx, ids);
    ctx.env.setSelection(['d1']);
    const t = tool('move', ctx.env);
    t.click?.(P(5, 5));
    t.move?.(P(5.5, 5.3));
    t.click?.(P(5.5, 5.3));
    const d = deslocamentos(ctx, antes, ids);
    expect(d.get('d1')!.x).toBeCloseTo(0.5, 6);
    expect(d.get('d1')!.y).toBeCloseTo(0.3, 6);
    for (const id of ['cx', 'd2']) {
      expect(d.get(id)!.x).toBeCloseTo(d.get('d1')!.x, 9);
      expect(d.get(id)!.y).toBeCloseTo(d.get('d1')!.y, 9);
    }
    expect((ctx.store.project.elements['d1'] as Component).caixaId).toBe('cx');
    ctx.store.undo();
    for (const id of ids) {
      expect(pose(ctx, id).x).toBeCloseTo(antes.get(id)!.x, 9);
      expect(pose(ctx, id).y).toBeCloseTo(antes.get(id)!.y, 9);
    }
  });

  it('com a caixa selecionada, os dois dispositivos dela andam juntos', () => {
    const ctx = ambiente();
    const ids = cenaComCaixa(ctx);
    const antes = guardar(ctx, ids);
    ctx.env.setSelection(['cx']);
    const t = tool('move', ctx.env);
    t.click?.(P(5, 5));
    t.click?.(P(5.4, 5.2));
    const d = deslocamentos(ctx, antes, ids);
    for (const id of ['cx', 'd1', 'd2']) {
      expect(d.get(id)!.x).toBeCloseTo(0.4, 6);
      expect(d.get(id)!.y).toBeCloseTo(0.2, 6);
    }
    ctx.store.undo();
    for (const id of ids) expect(pose(ctx, id).x).toBeCloseTo(antes.get(id)!.x, 9);
  });

  it('o arrasto do Selecionar também leva a caixa e os outros dispositivos, num só passo de desfazer', () => {
    const ctx = ambiente();
    const ids = cenaComCaixa(ctx);
    const antes = guardar(ctx, ids);
    ctx.env.setSelection(['d1']);
    const t = tool('select', ctx.env);
    t.down?.(P(1, 1));
    t.drag?.(P(1.5, 1.3));
    t.up?.(P(1.5, 1.3));
    const d = deslocamentos(ctx, antes, ids);
    expect(Math.hypot(d.get('d1')!.x, d.get('d1')!.y)).toBeGreaterThan(0.1);
    for (const id of ['cx', 'd2']) {
      expect(d.get(id)!.x).toBeCloseTo(d.get('d1')!.x, 9);
      expect(d.get(id)!.y).toBeCloseTo(d.get('d1')!.y, 9);
    }
    ctx.store.undo();
    for (const id of ids) {
      expect(pose(ctx, id).x).toBeCloseTo(antes.get(id)!.x, 9);
      expect(pose(ctx, id).y).toBeCloseTo(antes.get(id)!.y, 9);
    }
  });

  it('dispositivo sem caixa anda sozinho: não puxa outro ponto nem a caixa de outra pessoa', () => {
    const ctx = ambiente();
    cenaComCaixa(ctx);
    colocar(ctx, 'fam_tomada_2p_t', 'solto', 3, 3);
    const antes = guardar(ctx, ['cx', 'd1', 'd2', 'solto']);
    ctx.env.setSelection(['solto']);
    const t = tool('move', ctx.env);
    t.click?.(P(5, 5));
    t.click?.(P(5.5, 5.3));
    const d = deslocamentos(ctx, antes, ['cx', 'd1', 'd2', 'solto']);
    expect(d.get('solto')!.x).toBeCloseTo(0.5, 6);
    expect(d.get('solto')!.y).toBeCloseTo(0.3, 6);
    for (const id of ['cx', 'd1', 'd2']) {
      expect(d.get(id)!.x).toBeCloseTo(0, 9);
      expect(d.get(id)!.y).toBeCloseTo(0, 9);
    }
  });
});
