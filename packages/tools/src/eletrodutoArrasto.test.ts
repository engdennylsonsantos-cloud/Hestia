import { describe, expect, it } from 'vitest';
import { redeEntreCaixas } from './modificarMepTestUtil.ts';
import { trechoDoProjeto } from './tuboTrecho.ts';
import { P, tool } from './testEnv.ts';

/*
 * Vistoria elétrica 11/12, G5: arrastar o corpo de um eletroduto LIGADO não pode desfazer a ligação em silêncio nem abrir a janela
 * "Aviso" genérica. O arrasto do corpo é recusado na barra (com a saída pelas alças ou Alt); Alt continua sendo o "Desconectar".
 */

describe('arrasto do corpo de eletroduto ligado', () => {
  it('arrastar para o lado é recusado com aviso na barra, sem diálogo e sem mexer no projeto', () => {
    const ctx = redeEntreCaixas(2);
    const msgs: string[] = [];
    ctx.env.say = (m) => { msgs.push(m); };
    ctx.env.setSelection(['t1']);
    const antes = JSON.stringify(ctx.store.project);
    const s = tool('select', ctx.env);
    s.move(P(0.6, 0.02));
    s.down!(P(0.6, 0.02));
    s.drag!(P(0.6, 0.6));
    s.up!(P(0.6, 0.6));
    expect(JSON.stringify(ctx.store.project)).toBe(antes);
    expect(msgs.join(' ')).toMatch(/alças|Alt/i);
    expect(ctx.alertas()).toEqual([]);
    expect(trechoDoProjeto(ctx.store.project, 't1')!.b[1]).toBeCloseTo(trechoDoProjeto(ctx.store.project, 't1')!.a[1], 4);
  });

  it('com Alt (Desconectar) o trecho anda e a ligação não é desfeita por diálogo genérico', () => {
    const ctx = redeEntreCaixas(2);
    ctx.env.setSelection(['t1']);
    const antes = JSON.stringify(ctx.store.project);
    const s = tool('select', ctx.env);
    s.move(P(0.6, 0.02));
    s.down!(P(0.6, 0.02, { alt: true }));
    s.drag!(P(0.6, 0.6, { alt: true }));
    s.up!(P(0.6, 0.6, { alt: true }));
    expect(JSON.stringify(ctx.store.project)).not.toBe(antes);
    expect(ctx.alertas()).toEqual([]);
  });

  it('arrastar ao longo do eixo do eletroduto continua acompanhando a ligação (estica)', () => {
    const ctx = redeEntreCaixas(2);
    // Zoom de teste perto: a alça das portas é de 4 px; assim o clique no corpo da caixa não cai numa porta.
    ctx.env.metersPerPixel = () => 0.002;
    ctx.env.setSelection(['c2']);
    const antes = trechoDoProjeto(ctx.store.project, 't1')!.b[0] - trechoDoProjeto(ctx.store.project, 't1')!.a[0];
    const s = tool('select', ctx.env);
    s.move(P(2.03, 0.03));
    s.down!(P(2.03, 0.03));
    s.drag!(P(2.53, 0.03));
    s.up!(P(2.53, 0.03));
    const depois = trechoDoProjeto(ctx.store.project, 't1')!.b[0] - trechoDoProjeto(ctx.store.project, 't1')!.a[0];
    expect(depois).toBeGreaterThan(antes + 0.2);
    expect(ctx.alertas()).toEqual([]);
  });
});
