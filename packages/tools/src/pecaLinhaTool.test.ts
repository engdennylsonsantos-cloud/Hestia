import { beforeEach, describe, expect, it } from 'vitest';
import { comps, preparar, problemas, SOL, tubosDe } from './modificarMepTestUtil.ts';
import { clickAt, P, tool } from './testEnv.ts';
import { opcoesTubo } from './tuboTool.ts';

describe('M15 — Ferramenta Peça em linha (interação)', () => {
  beforeEach(() => {
    opcoesTubo.declividade = 0;
  });

  it('Tab muda referência, digita 450mm e insere sem clique; Espaço gira 90° e Esc sai', () => {
    const { ctx, t } = preparar(SOL, 25, 0.5);
    clickAt(t, 0, 0);
    clickAt(t, 2, 0);
    t.cancel();

    const pl = tool('pecaLinha', ctx.env);
    pl.move(P(1, 0));
    expect(pl.inputPrompt()).toContain('Ponta A');
    pl.tab();
    expect(pl.inputPrompt()).toContain('Ponta B');
    pl.space?.();
    expect(ctx.options.pecaLinhaGiro).toBe(1);

    expect(pl.type('450mm')).toBe(true);
    expect(comps(ctx).filter((c) => c.familyId.endsWith('gaveta'))).toHaveLength(1);
    const parts = tubosDe(ctx, SOL).sort((a, b) => a.a[0] - b.a[0]);
    expect(parts).toHaveLength(2);
    expect(parts[1]!.b[0] - parts[1]!.a[0]).toBeLessThan(0.5);
    expect(problemas(ctx.store.project)).toEqual([]);

    pl.cancel();
    expect(ctx.done()).toBeGreaterThanOrEqual(1);
  });
});
