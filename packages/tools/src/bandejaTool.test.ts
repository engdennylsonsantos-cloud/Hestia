import { describe, expect, it } from 'vitest';
import { isComponent, type Component } from '@hestia/model';
import { BandejaTool, CONFIG_BANDEJA, FAMILIA_BANDEJA, larguraInicialDaBandeja, opcoesBandeja, tipoDeEletrocalha } from './bandejaTool.ts';
import { createTool } from './registry.ts';
import { clickAt, makeEnv, tool } from './testEnv.ts';

/*
 * Ferramenta Bandeja (ficha M53): o motor do Tubo configurado para a eletrocalha. As peças (reta, curva, tê) dependem do tipo de
 * tubulação da eletrocalha (ficha M30): os testes de traçado só rodam quando o tipo existe; os demais valem sempre.
 */

const comps = (ctx: ReturnType<typeof makeEnv>): Component[] => Object.values(ctx.store.project.elements).filter(isComponent);
const temTipo = tipoDeEletrocalha() !== undefined;

function ambiente() {
  const ctx = makeEnv();
  const msgs: string[] = [];
  ctx.env.say = (m: string) => { msgs.push(m); };
  return { ctx, msgs, t: tool('bandeja', ctx.env) };
}

describe('M53: ferramenta Bandeja', () => {
  it('o registro cria a BandejaTool com o id e o rótulo certos', () => {
    const { ctx } = ambiente();
    const t = createTool('bandeja', ctx.env);
    expect(t).toBeInstanceOf(BandejaTool);
    expect(t.id).toBe('bandeja');
    expect(t.label).toBe('Bandeja');
  });

  it('a família inicial é a eletrocalha reta e a largura inicial é a do tipo (100 mm sem tipo)', () => {
    expect(CONFIG_BANDEJA.familiaInicial(undefined, undefined)).toBe(FAMILIA_BANDEJA);
    expect(CONFIG_BANDEJA.familiaInicial(undefined, 'outra')).toBe('outra');
    const esperada = tipoDeEletrocalha()?.bitolas?.[0] ?? 100;
    expect(larguraInicialDaBandeja()).toBe(esperada);
    expect(opcoesBandeja.dn).toBe(esperada);
    expect(opcoesBandeja.familiaId).toBe(FAMILIA_BANDEJA);
  });

  it('cancelar antes do primeiro clique sai da ferramenta sem criar nada', () => {
    const { ctx, t } = ambiente();
    t.cancel();
    expect(ctx.done()).toBe(1);
    expect(comps(ctx)).toHaveLength(0);
  });

  it('um clique só abre o traçado: Esc cancela o passo e nada é gravado', () => {
    const { ctx, t } = ambiente();
    clickAt(t, 0, 0);
    t.cancel();
    expect(ctx.done()).toBe(0);
    expect(comps(ctx)).toHaveLength(0);
  });

  it.skipIf(!temTipo)('dois cliques em linha criam uma ou mais barras de eletrocalha ligadas', () => {
    const { ctx, t } = ambiente();
    clickAt(t, 0, 0);
    clickAt(t, 3, 0);
    const calhas = comps(ctx).filter((c) => c.familyId === FAMILIA_BANDEJA);
    expect(calhas.length).toBeGreaterThanOrEqual(1);
  });

  it.skipIf(!temTipo)('em L entra a curva 90°; cada trecho é um passo de desfazer (como no Tubo): o primeiro Ctrl+Z tira a curva e o segundo trecho', () => {
    const { ctx, t } = ambiente();
    clickAt(t, 0, 0);
    clickAt(t, 3, 0);
    clickAt(t, 3, 3);
    expect(comps(ctx).some((c) => c.familyId === 'fam_eletrocalha_curva')).toBe(true);
    ctx.store.undo();
    expect(comps(ctx).some((c) => c.familyId === 'fam_eletrocalha_curva')).toBe(false);
    expect(comps(ctx).filter((c) => c.familyId.startsWith('fam_eletrocalha')).length).toBeGreaterThanOrEqual(1);
    ctx.store.undo();
    expect(comps(ctx).filter((c) => c.familyId.startsWith('fam_eletrocalha'))).toHaveLength(0);
  });
});
