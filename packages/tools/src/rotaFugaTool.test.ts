import { describe, expect, it } from 'vitest';
import { casaDeTresComodos } from '@hestia/engine';
import { makeEnv, P, tool } from './testEnv.ts';

/* Ficha M98: cliques formam a polilinha; clique na porta marca a saída; Enter grava em 1 passo; Esc cancela. */

function ctx() {
  const c = makeEnv(casaDeTresComodos());
  c.store.exec({ type: 'addOpening', opening: { id: 'saida', kind: 'door', typeId: 'ot_p90', hostId: 'ext_0', offset: 4, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  return c;
}
const rotas = (c: ReturnType<typeof ctx>) => Object.values(c.store.project.rotasFuga ?? {});

describe('ferramenta Rota de fuga', () => {
  it('dois cliques (ponto distante e porta) + Enter gravam a rota com a saída marcada', () => {
    const c = ctx();
    const t = tool('rotaFuga', c.env);
    t.click(P(4, 4));
    t.click(P(-0.07, 4));
    t.confirm();
    const [r] = rotas(c);
    expect(rotas(c)).toHaveLength(1);
    expect(r!.saidaId).toBe('saida');
    expect(r!.nome).toBe('Rota 1');
    expect(r!.pontos).toHaveLength(2);
    expect(r!.pontos[0]![0]).toBeGreaterThan(3000);
    expect(r!.pontos[1]![0]).toBeLessThan(100);
  });

  it('a gravação é um passo só de desfazer', () => {
    const c = ctx();
    const t = tool('rotaFuga', c.env);
    t.click(P(4, 4));
    t.click(P(-0.07, 4));
    t.confirm();
    c.store.undo();
    expect(rotas(c)).toHaveLength(0);
  });

  it('Enter com um ponto só não grava; sem porta a rota fica sem saída', () => {
    const c = ctx();
    const t = tool('rotaFuga', c.env);
    t.click(P(2, 2));
    t.confirm();
    expect(rotas(c)).toHaveLength(0);
    t.click(P(2, 6));
    t.confirm();
    expect(rotas(c)).toHaveLength(1);
    expect(rotas(c)[0]!.saidaId).toBeUndefined();
  });

  it('a prévia mostra o comprimento; Esc cancela em dois passos', () => {
    const c = ctx();
    const t = tool('rotaFuga', c.env);
    t.click(P(2, 2));
    t.move(P(2, 5));
    expect(t.preview().some((i) => i.kind === 'label')).toBe(true);
    t.cancel();
    expect(t.preview()).toEqual([]);
    expect(c.done()).toBe(0);
    t.cancel();
    expect(c.done()).toBe(1);
    expect(rotas(c)).toHaveLength(0);
  });
});
