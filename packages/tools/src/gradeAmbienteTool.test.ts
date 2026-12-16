import { describe, expect, it } from 'vitest';
import { alturaBaseDoBicoMm, ambientesDoNivel, familiaHidranteTeste, salaIsolada } from '@hestia/engine';
import { isComponent, type Component } from '@hestia/model';
import { makeEnv, P, tool } from './testEnv.ts';

/* Ficha M96: clique no ambiente, prévia ao vivo, Enter grava a grade numa transação; Esc cancela; só chuveiros. */

const ctx = (l = 6, a = 6) => makeEnv(salaIsolada(l, a, [familiaHidranteTeste('fam_inc_sprinkler_pendente')]));
const chuveiros = (c: ReturnType<typeof ctx>): Component[] => Object.values(c.store.project.elements).filter((e): e is Component => isComponent(e));

describe('ferramenta Grade no ambiente', () => {
  it('sala de 6 x 6: clique, Enter e 4 chuveiros, todos com a base do bico abaixo do forro', () => {
    const c = ctx();
    const t = tool('gradeAmbiente', c.env);
    t.click(P(3, 3));
    expect(t.preview().filter((i) => i.kind === 'polygon')).toHaveLength(4);
    t.confirm();
    const lista = chuveiros(c);
    expect(lista).toHaveLength(4);
    const hInst = alturaBaseDoBicoMm(c.store.project, ambientesDoNivel(c.store.project, 'lv_0')[0]!.peDireito);
    for (const k of lista) {
      expect(k.familyId).toBe('fam_inc_sprinkler_pendente');
      expect(k.values?.hInst).toBe(hInst);
    }
  });

  it('um passo só de desfazer; só chuveiros entram no projeto', () => {
    const c = ctx();
    const t = tool('gradeAmbiente', c.env);
    t.click(P(3, 3));
    t.confirm();
    expect(new Set(chuveiros(c).map((k) => k.familyId))).toEqual(new Set(['fam_inc_sprinkler_pendente']));
    c.store.undo();
    expect(chuveiros(c)).toHaveLength(0);
  });

  it('espaçamento digitado muda a contagem; clique fora de ambiente não faz nada; Esc cancela sem gravar', () => {
    const c = ctx();
    const t = tool('gradeAmbiente', c.env);
    t.click(P(40, 40));
    expect(t.preview()).toEqual([]);
    t.click(P(3, 3));
    expect(t.type('2')).toBe(true);
    expect(t.preview().filter((i) => i.kind === 'polygon').length).toBeGreaterThan(4);
    t.cancel();
    t.cancel();
    expect(chuveiros(c)).toHaveLength(0);
    expect(c.done()).toBe(1);
  });

  it('Enter sem ambiente escolhido não grava', () => {
    const c = ctx(3, 2);
    const t = tool('gradeAmbiente', c.env);
    t.confirm();
    expect(chuveiros(c)).toHaveLength(0);
  });
});
