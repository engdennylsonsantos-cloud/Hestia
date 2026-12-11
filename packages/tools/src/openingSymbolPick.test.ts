import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeWall } from '@hestia/model';
import { makeEnv, P, tool } from './testEnv.ts';

/**
 * Seleção em planta pelo desenho da abertura, não só pelo vão (pedido do dono): o clique no símbolo — folha aberta,
 * arco da porta, projeção da janela, batente — seleciona a abertura; o hover destaca a mesma abertura. Geometria da
 * cena (tudo no lv_0): parede reta de 6 m no eixo x, porta `d` (80 cm) no offset 1 e janela de abrir `j` (120 cm,
 * `ot_ja120`) no offset 4. Os pontos abaixo são literais tirados do desenho do símbolo nessa cena.
 */
function cena() {
  const store = new ProjectStore(createEmptyProject());
  store.exec({ type: 'addWall', wall: makeWall({ id: 'w', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 } }) });
  store.exec({ type: 'addOpening', opening: { id: 'd', kind: 'door', typeId: 'ot_p80', hostId: 'w', offset: 1, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  store.exec({ type: 'addOpening', opening: { id: 'j', kind: 'window', typeId: 'ot_ja120', hostId: 'w', offset: 4, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  return makeEnv(store);
}

const click = (ctx: ReturnType<typeof cena>, x: number, y: number): string[] => {
  const t = tool('select', ctx.env);
  t.down?.(P(x, y));
  t.up?.(P(x, y));
  return ctx.sel();
};

describe('picking da abertura pelo símbolo em planta', () => {
  it('clicar no arco da porta seleciona a porta', () => {
    expect(click(cena(), 1, 0.742)).toEqual(['d']);
  });

  it('clicar na folha aberta da porta seleciona a porta', () => {
    expect(click(cena(), 0.66, 0.5)).toEqual(['d']);
  });

  it('clicar na linha de projeção da janela (folha aberta) seleciona a janela', () => {
    expect(click(cena(), 3.885, 0.319)).toEqual(['j']);
  });

  it('clicar longe do símbolo e da parede não seleciona nada', () => {
    expect(click(cena(), 3, 2)).toEqual([]);
  });

  it('funciona com abertura em parede curva', () => {
    const store = new ProjectStore(createEmptyProject());
    store.exec({ type: 'addWall', wall: makeWall({ id: 'cw', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, sag: 0.8 }) });
    store.exec({ type: 'addOpening', opening: { id: 'cd', kind: 'door', typeId: 'ot_p80', hostId: 'cw', offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
    const ctx = makeEnv(store);
    expect(click(ctx, 1.495, 1.569)).toEqual(['cd']);
  });

  it('hover no desenho do símbolo destaca a abertura', () => {
    const ctx = cena();
    const t = tool('select', ctx.env);
    t.move(P(1, 0.742));
    expect(t.preview()).toEqual([{ kind: 'highlight', ids: ['d'] }]);
    t.move(P(3.885, 0.319));
    expect(t.preview()).toEqual([{ kind: 'highlight', ids: ['j'] }]);
    t.move(P(3, 2));
    expect(t.preview()).toEqual([]);
  });
});
