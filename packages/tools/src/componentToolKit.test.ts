import { describe, expect, it, afterEach } from 'vitest';
import { familiaDaBiblioteca, isComponent, makeRoom, makeWall, type Component } from '@hestia/model';
import { definirAplicadorDeKit, type AplicadorDeKit } from './componentTool.ts';
import { makeEnv, P, tool } from './testEnv.ts';

/*
 * Componente em modo "clicar no ambiente" (ficha M45): a prévia mostra o kit inteiro, R gira a prévia e o clique aplica o kit num
 * único passo de desfazer. Sala de 2,0 x 2,4 m montada com paredes do projeto de teste; kit real dos dados (M46).
 */

const FAMILIAS_ELETRICAS = ['dispositivo_eletrico', 'luminaria', 'iluminacao'];

function salaDe(w = 2, h = 2.4) {
  const ctx = makeEnv();
  const pts = [{ x: 0, y: 0 }, { x: 0, y: h }, { x: w, y: h }, { x: w, y: 0 }];
  pts.forEach((a, i) => ctx.store.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: pts[(i + 1) % 4]!, locationLine: 'finishInterior' }) }));
  ctx.store.exec({ type: 'addRoom', room: makeRoom({ id: 'r', levelId: 'lv_0', name: 'Banho', number: '1', point: { x: w / 2, y: h / 2 } }) });
  ctx.options.kitAmbienteId = 'kit_banho_social';
  ctx.options.kitGiros = 0;
  return ctx;
}

const componentes = (ctx: ReturnType<typeof makeEnv>): Component[] =>
  Object.values(ctx.store.project.elements).filter(isComponent);

afterEach(() => definirAplicadorDeKit(null));

describe('Componente no modo kit', () => {
  it('a prévia desenha um retângulo por aparelho do kit e um rótulo com o resumo', () => {
    const ctx = salaDe();
    const t = tool('component', ctx.env);
    t.move(P(1, 1.2));
    expect(t.preview().filter((i) => i.kind === 'polygon')).toHaveLength(3);
    expect(t.preview().filter((i) => i.kind === 'label')).toHaveLength(1);
  });

  it('o clique aplica o kit inteiro e um Ctrl+Z desfaz todos os aparelhos', () => {
    const ctx = salaDe();
    const t = tool('component', ctx.env);
    t.click(P(1, 1.2));
    const lista = componentes(ctx);
    expect(lista).toHaveLength(3);
    expect(lista.map((c) => c.familyId)).toEqual(['fam_vaso_sanitario', 'fam_lavatorio', 'fam_chuveiro_misturador']);
    for (const c of lista) {
      const categoria = String((ctx.store.project.componentFamilies?.[c.familyId] ?? familiaDaBiblioteca(c.familyId))?.categoria);
      expect(FAMILIAS_ELETRICAS).not.toContain(categoria);
    }
    ctx.store.undo();
    expect(componentes(ctx)).toHaveLength(0);
  });

  it('R gira a prévia do kit e o giro vale para o próximo clique', () => {
    const ctx = salaDe(3, 3);
    const t = tool('component', ctx.env);
    t.move(P(1.5, 1.5));
    const antes = t.preview().filter((i) => i.kind === 'polygon');
    expect(t.key?.('r')).toBe(true);
    const depois = t.preview().filter((i) => i.kind === 'polygon');
    expect(depois).not.toEqual(antes);
    t.click(P(1.5, 1.5));
    expect(componentes(ctx)).toHaveLength(3);
    expect(componentes(ctx)[0]!.rotation).not.toBeCloseTo(0, 6);
    expect(ctx.options.kitGiros).toBe(1);
  });

  it('ambiente 1000 x 1000: aplica só o que cabe, sem lançar', () => {
    const ctx = salaDe(1, 1);
    const t = tool('component', ctx.env);
    t.click(P(0.5, 0.5));
    expect(componentes(ctx).length).toBeLessThan(3);
  });

  it('fora de ambiente não grava nada', () => {
    const ctx = salaDe();
    const t = tool('component', ctx.env);
    t.click(P(5, 5));
    expect(componentes(ctx)).toHaveLength(0);
  });

  it('o aplicador registrado pela interface recebe o ambiente, o giro e o "ligar à rede"', () => {
    const ctx = salaDe();
    const chamadas: Array<[string, number, boolean]> = [];
    const aplicador: AplicadorDeKit = (_kit, ambienteId, giros, ligar) => { chamadas.push([ambienteId, giros, ligar]); return ['cm_do_app']; };
    definirAplicadorDeKit(aplicador);
    ctx.options.kitLigarAoAplicar = true;
    const t = tool('component', ctx.env);
    t.click(P(1, 1.2));
    expect(chamadas).toEqual([['r', 0, true]]);
    expect(ctx.sel()).toEqual(['cm_do_app']);
    expect(ctx.options.kitLigarAoAplicar).toBe(false);
  });

  it('Esc sai da ferramenta e limpa as opções do kit', () => {
    const ctx = salaDe();
    const t = tool('component', ctx.env);
    t.cancel();
    expect(ctx.done()).toBe(1);
    expect(ctx.options.kitAmbienteId).toBeUndefined();
  });
});
