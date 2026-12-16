import { describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, isComponent, type Component } from '@hestia/model';
import { pecaEletricaEm } from './interruptorTool.ts';
import { clickAt, makeEnv, tool } from './testEnv.ts';

/*
 * Ficha M56: a ferramenta Interruptor liga interruptor e luminária (simples), acrescenta interruptores (paralelo e
 * intermediário) e solta luminárias com Alt. Cada clique grava num passo de desfazer.
 */

type Ctx = ReturnType<typeof makeEnv>;

function peca(ctx: Ctx, familia: string, id: string, x: number, y: number): void {
  const f = familiaDaBiblioteca(familia);
  if (!f) throw new Error(`família ausente: ${familia}`);
  if (!ctx.store.project.componentFamilies?.[familia]) ctx.store.exec({ type: 'upsertFamily', family: structuredClone(f) });
  ctx.store.exec({ type: 'addComponent', component: { id, kind: 'component', familyId: familia, typeId: f.tipoPadrao ?? f.tipos[0]?.id ?? null, levelId: 'lv_0', x, y, z: 0, rotation: 0, mirrored: false, values: {}, mark: '' } as unknown as Component });
}

function cena() {
  const ctx = makeEnv();
  const msgs: string[] = [];
  ctx.env.say = (m: string) => { msgs.push(m); };
  peca(ctx, 'fam_interruptor_simples', 'i1', 0, 0);
  peca(ctx, 'fam_interruptor_simples', 'i2', 4, 0);
  peca(ctx, 'fam_interruptor_simples', 'i3', 8, 0);
  peca(ctx, 'fam_luminaria_spot_embutido', 'l1', 1, 3);
  peca(ctx, 'fam_luminaria_spot_embutido', 'l2', 2, 3);
  peca(ctx, 'fam_tomada_2p_t', 't1', 6, 3);
  return { ctx, msgs, t: tool('interruptor', ctx.env) };
}
const comandos = (c: Ctx) => Object.values(c.store.project.comandosEletricos ?? {});

describe('M56: ferramenta Interruptor', () => {
  it('interruptor e depois luminárias: um comando simples com as duas', () => {
    const { ctx, t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 1, 3);
    clickAt(t, 2, 3);
    expect(comandos(ctx)).toHaveLength(1);
    expect(comandos(ctx)[0]).toMatchObject({ interruptorId: 'i1', luminariaIds: ['l1', 'l2'], tipo: 'simples' });
  });

  it('cada clique é um passo de desfazer', () => {
    const { ctx, t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 1, 3);
    clickAt(t, 2, 3);
    ctx.store.undo();
    expect(comandos(ctx)[0]!.luminariaIds).toEqual(['l1']);
    ctx.store.undo();
    expect(comandos(ctx)).toHaveLength(0);
  });

  it('segundo interruptor vira paralelo e o terceiro, intermediário', () => {
    const { ctx, t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 1, 3);
    clickAt(t, 4, 0);
    expect(comandos(ctx)[0]).toMatchObject({ tipo: 'paralelo', interruptoresExtras: ['i2'] });
    clickAt(t, 8, 0);
    expect(comandos(ctx)[0]).toMatchObject({ tipo: 'intermediario', interruptoresExtras: ['i2', 'i3'] });
  });

  it('segundo interruptor sem luminária ligada ao primeiro é recusado com aviso', () => {
    const { ctx, msgs, t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 4, 0);
    expect(comandos(ctx)).toHaveLength(0);
    expect(msgs.at(-1)).toMatch(/ao menos uma luminária/);
  });

  it('tomada não é alvo; clique no vazio avisa', () => {
    const { ctx, msgs, t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 6, 3);
    expect(comandos(ctx)).toHaveLength(0);
    expect(msgs.at(-1)).toMatch(/interruptor ou numa luminária/);
  });

  it('luminária sem interruptor escolhido pede o interruptor primeiro', () => {
    const { ctx, msgs, t } = cena();
    clickAt(t, 1, 3);
    expect(comandos(ctx)).toHaveLength(0);
    expect(msgs.at(-1)).toMatch(/primeiro o interruptor/);
  });

  it('Alt + clique solta a luminária e apaga o comando vazio', () => {
    const { ctx, t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 1, 3);
    clickAt(t, 1, 3, { alt: true });
    expect(comandos(ctx)).toHaveLength(0);
  });

  it('luminária de outro interruptor é recusada', () => {
    const { ctx, msgs, t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 1, 3);
    t.cancel();
    clickAt(t, 4, 0);
    clickAt(t, 1, 3);
    expect(comandos(ctx)).toHaveLength(1);
    expect(msgs.at(-1)).toMatch(/outro interruptor/);
  });

  it('Esc primeiro desfaz a escolha e só depois sai', () => {
    const { ctx, t } = cena();
    clickAt(t, 0, 0);
    t.cancel();
    expect(ctx.done()).toBe(0);
    clickAt(t, 1, 3);
    expect(comandos(ctx)).toHaveLength(0);
    t.cancel();
    expect(ctx.done()).toBe(1);
  });

  it('a prévia mostra as linhas dos comandos gravados', () => {
    const { t } = cena();
    clickAt(t, 0, 0);
    clickAt(t, 1, 3);
    const linhas = t.preview().filter((i) => i.kind === 'line');
    expect(linhas.length).toBeGreaterThanOrEqual(1);
  });

  it('pecaEletricaEm acha pelo centro, respeita o pavimento e aceita o hit do 3D', () => {
    const { ctx } = cena();
    const p = ctx.store.project;
    expect(pecaEletricaEm(p, 'lv_0', { x: 0.05, y: 0 }, 0.01)).toEqual({ id: 'i1', classe: 'interruptor' });
    expect(pecaEletricaEm(p, 'lv_0', { x: 3, y: 3 }, 0.01)).toBeNull();
    expect(pecaEletricaEm(p, 'outro', { x: 0, y: 0 }, 0.01)).toBeNull();
    expect(pecaEletricaEm(p, 'lv_0', { x: 99, y: 99 }, 0.01, 'l1')).toEqual({ id: 'l1', classe: 'luminaria' });
    expect(isComponent(p.elements.t1!)).toBe(true);
    expect(pecaEletricaEm(p, 'lv_0', { x: 6, y: 3 }, 0.01)).toBeNull();
  });
});
