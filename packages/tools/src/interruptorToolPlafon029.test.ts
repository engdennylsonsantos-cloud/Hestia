import { describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, type Component } from '@hestia/model';
import { pecaEletricaEm } from './interruptorTool.ts';
import { clickAt, makeEnv, tool } from './testEnv.ts';

/*
 * Vistoria elétrica 11/12 (A3): o plafon desenha a partir do canto, mas o Comando de luz mede ao ponto de inserção. O clique
 * passa a valer em qualquer ponto do corpo desenhado (centro e borda), não só na origem da peça.
 */

type Ctx = ReturnType<typeof makeEnv>;

function peca(ctx: Ctx, familia: string, id: string, x: number, y: number): void {
  const f = familiaDaBiblioteca(familia);
  if (!f) throw new Error(`família ausente: ${familia}`);
  if (!ctx.store.project.componentFamilies?.[familia]) ctx.store.exec({ type: 'upsertFamily', family: structuredClone(f) });
  ctx.store.exec({
    type: 'addComponent',
    component: {
      id, kind: 'component', familyId: familia, typeId: f.tipoPadrao ?? f.tipos[0]?.id ?? null,
      levelId: 'lv_0', x, y, z: 0, rotation: 0, mirrored: false, values: {}, mark: '',
    } as unknown as Component,
  });
}

describe('Comando de luz clica em qualquer ponto do plafon (A3)', () => {
  it('a peça é achada no centro do desenho (origem + L/2, P/2) e na borda, mas não fora do corpo', () => {
    const ctx = makeEnv();
    peca(ctx, 'fam_luz_plafon', 'l1', 3.5, 2);
    const p = ctx.store.project;
    // Plafon de 400 × 400 mm com origem no canto: centro em (3,7; 2,2).
    expect(pecaEletricaEm(p, 'lv_0', { x: 3.7, y: 2.2 }, 0.01)).toEqual({ id: 'l1', classe: 'luminaria' });
    expect(pecaEletricaEm(p, 'lv_0', { x: 3.9, y: 2.2 }, 0.01)).toEqual({ id: 'l1', classe: 'luminaria' });
    expect(pecaEletricaEm(p, 'lv_0', { x: 3.5, y: 2 }, 0.01)).toEqual({ id: 'l1', classe: 'luminaria' });
    expect(pecaEletricaEm(p, 'lv_0', { x: 3.2, y: 2.2 }, 0.01)).toBeNull();
  });

  it('interruptor escolhido + clique no centro do plafon grava o comando', () => {
    const ctx = makeEnv();
    peca(ctx, 'fam_interruptor_simples', 'i1', 0, 0);
    peca(ctx, 'fam_luz_plafon', 'l1', 1, 3);
    const t = tool('interruptor', ctx.env);
    clickAt(t, 0, 0);
    clickAt(t, 1.2, 3.2);
    const comandos = Object.values(ctx.store.project.comandosEletricos ?? {});
    expect(comandos).toHaveLength(1);
    expect(comandos[0]).toMatchObject({ interruptorId: 'i1', luminariaIds: ['l1'] });
  });
});
