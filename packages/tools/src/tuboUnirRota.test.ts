import { beforeEach, describe, expect, it } from 'vitest';
import { opcoesTubo } from './tuboTool.ts';
import { opcoesEletroduto } from './eletrodutoTool.ts';
import { clickAt, tool } from './testEnv.ts';
import { ESG, pecasDe, preparar, problemas, redeEmL, tubosDe, type Ctx } from './modificarMepTestUtil.ts';
import { aplicarAjusteQuedaUniao, planejarUniaoAlternativas } from './tuboUnir.ts';
import { planejarCanto } from './tuboAparaCanto.ts';
import { trechoDoProjeto } from './tuboTrecho.ts';

/* Testes da ficha M14: Unir e Aparar ao canto com rota automática, Tab alternando opções, recolhimento de barras e sugestão de queda. */

beforeEach(() => {
  opcoesTubo.declividade = 0;
  opcoesEletroduto.declividade = 0;
});

function trechosDesnivelados(): Ctx {
  const { ctx, t } = preparar(ESG, 100, 0.2);
  clickAt(t, 0, 0);
  clickAt(t, 2, 0);
  t.cancel();
  opcoesTubo.z = 0.8;
  clickAt(t, 3, 2);
  clickAt(t, 5, 2);
  t.cancel();
  return ctx;
}

describe('M14 — Aparar, Estender e Unir com rota automática e barras', () => {
  it('unir tubos ortogonais/desviados em cotas diferentes usa planejarLigacao com >= 2 alternativas e Tab alterna + Enter confirma', () => {
    const { ctx, t } = preparar(ESG, 100, 0.2);
    clickAt(t, 0, 0);
    clickAt(t, 2, 0);
    t.cancel();
    opcoesTubo.z = 0.8;
    clickAt(t, 3.5, 2);
    clickAt(t, 3.5, 4);
    t.cancel();

    const ts = tubosDe(ctx);
    expect(ts).toHaveLength(2);
    const alts = planejarUniaoAlternativas(
      ctx.store.project,
      { id: ts[0]!.tubo.c.id, at: { x: 1.9, y: 0 } },
      { id: ts[1]!.tubo.c.id, at: { x: 3.5, y: 2.1 } },
    );
    expect(alts.length).toBeGreaterThanOrEqual(2);
    expect(alts.every((a) => a.bloqueado === undefined)).toBe(true);

    const falas: string[] = [];
    ctx.env.say = (m) => falas.push(m);
    const join = tool('joins', ctx.env);
    clickAt(join, 1.9, 0);
    join.move({ raw: { x: 3.5, y: 2.1 }, shift: false, ctrl: false, alt: false });
    join.tab();
    expect(falas.some((m) => /Opção 2 de/.test(m))).toBe(true);
    join.confirm();
    expect(problemas(ctx.store.project)).toEqual([]);
  });

  it('unir duas sequências de múltiplas barras recalcula barras e luvas em 1 transação', () => {
    const { ctx, t } = preparar(ESG, 100, 0.5);
    clickAt(t, 0, 0);
    clickAt(t, 7.5, 0); // > 6m => 2 barras + luva
    t.cancel();
    clickAt(t, 8.5, 0);
    clickAt(t, 16, 0); // > 6m => 2 barras + luva
    t.cancel();

    const antes = structuredClone(ctx.store.project);
    const join = tool('joins', ctx.env);
    clickAt(join, 7.4, 0);
    clickAt(join, 8.6, 0);
    expect(problemas(ctx.store.project)).toEqual([]);
    expect(tubosDe(ctx, ESG).length).toBeGreaterThanOrEqual(3);
    expect(pecasDe(ctx, '_luva').length).toBeGreaterThanOrEqual(2);

    ctx.store.undo();
    expect(ctx.store.project).toEqual(antes);
  });

  it('aparar ao canto sobre sequências de múltiplas barras recolhe e renormaliza barras em 1 transação', () => {
    const { ctx, t } = preparar(ESG, 100, 0.5);
    clickAt(t, 0, 0);
    clickAt(t, 8, 0);
    t.cancel();
    clickAt(t, 7, -2);
    clickAt(t, 7, 7);
    t.cancel();

    const ts = tubosDe(ctx);
    const h = ts.find((x) => Math.abs(x.a[1] - x.b[1]) < 1e-4 && x.a[0] < 1)!;
    const v = ts.find((x) => Math.abs(x.a[0] - x.b[0]) < 1e-4)!;
    const plano = planejarCanto(ctx.store.project, { id: h.tubo.c.id, at: { x: 1, y: 0 } }, { id: v.tubo.c.id, at: { x: 7, y: 6 } });
    expect(plano.bloqueado).toBeUndefined();

    ctx.options.trimMode = 'canto';
    const tr = tool('trim', ctx.env);
    clickAt(tr, 1, 0);
    clickAt(tr, 7, 6);
    expect(problemas(ctx.store.project)).toEqual([]);
    expect(pecasDe(ctx, 'joelho90')).toHaveLength(1);
  });

  it('informa "faltam X mm de queda" e aplica sugestão de cota ao unir com declividade', () => {
    const { ctx, t } = preparar(ESG, 100, 0.2);
    clickAt(t, 0, 0);
    clickAt(t, 2, 0);
    t.cancel();
    opcoesTubo.z = 0.2;
    opcoesTubo.declividade = 2;
    clickAt(t, 3, 2);
    clickAt(t, 5, 2);
    t.cancel();
    const ts = tubosDe(ctx);
    const bId = ts[1]!.tubo.c.id;
    const alts = planejarUniaoAlternativas(
      ctx.store.project,
      { id: ts[0]!.tubo.c.id, at: { x: 1.9, y: 0 } },
      { id: bId, at: { x: 3.1, y: 2 } },
    );
    expect(alts.length).toBeGreaterThanOrEqual(1);
    const notaOuBloq = `${alts[0]!.nota ?? ''} ${alts[0]!.bloqueado ?? ''}`;
    expect(notaOuBloq).toMatch(/Faltam \d+ mm de queda/i);

    const aj = aplicarAjusteQuedaUniao(ctx.env, { id: ts[0]!.tubo.c.id, at: { x: 1.9, y: 0 } }, { id: bId, at: { x: 3.1, y: 2 } });
    expect(aj.ok).toBe(true);
    expect(aj.ajusteMm).toBeGreaterThan(0);
    const bDepois = trechoDoProjeto(ctx.store.project, bId)!;
    expect(Math.abs(bDepois.a[2] - 0.2)).toBeGreaterThan(0.01);
    void redeEmL;
    void trechosDesnivelados;
  });
});
