import { describe, expect, it } from 'vitest';
import { applyElementLevel, createEmptyProject, makeGuardaCorpo, type GuardaCorpo } from '@hestia/model';
import { projetoGuardaCorpo } from '../fixtureGuardaCorpo.ts';
import { montarCenaGC } from '../kernelGuardaCorpo.ts';
import { FLAG_DIREITO, FLAG_SOLDADO, guardaCaminhosRef } from './caminho.ts';

describe('guardaCaminhosRef (só para a paridade)', () => {
  const c = montarCenaGC(projetoGuardaCorpo().p);
  const r = guardaCaminhosRef(c, null, 1e-6);

  it('a fixture dá cadeias em planta e em cota coerentes', () => {
    const n = r.trechos.length / 5;
    expect(n).toBeGreaterThanOrEqual(6);
    expect(r.nos.length / 3).toBe(r.trechos.filter((_, i) => i % 5 === 3).reduce((a, b) => a + b, 0));
    expect(r.avisos).toEqual([]);
  });

  it('a escada reta tem um trecho por lado ligado, com cota crescente no esquerdo', () => {
    const gid = c.guardaDe.get('gc_e')!;
    const meus: number[][] = [];
    for (let i = 0; i < r.trechos.length; i += 5) if (r.trechos[i] === gid) meus.push(r.trechos.slice(i, i + 5));
    expect(meus).toHaveLength(2);
    expect(meus[1]![4]! & FLAG_DIREITO).toBe(FLAG_DIREITO);
    expect(meus[0]![4]! & FLAG_SOLDADO).toBe(0);
    expect(meus[0]![3]).toBe(2);
  });
});

describe('cota do guarda-corpo manual é relativa ao nível (r16)', () => {
  /** Guarda-corpo manual reto de (0,0) a (4,0), com a cota de base pedida. */
  const manualEm = (levelId: string, cotaBase: number): GuardaCorpo => {
    const g = makeGuardaCorpo({
      id: 'gc_nivel',
      levelId,
      typeId: 'gct_balaustres',
      cotaBase,
      hospedeiro: { tipo: 'manual', uso: 'varanda', caminho: [{ x: 0, y: 0, dz: 0 }, { x: 4, y: 0, dz: 0 }], fechado: false, ladoDeslocamento: 'esquerdo' },
    });
    return { ...g, order: 1 } as GuardaCorpo;
  };
  const zDosNos = (levelId: string, cotaBase: number): number[] => {
    const p = createEmptyProject();
    p.elements.gc_nivel = manualEm(levelId, cotaBase);
    const r = guardaCaminhosRef(montarCenaGC(p), null, 1e-6);
    return r.nos.filter((_, i) => i % 3 === 2);
  };

  it('nível com elevação 3 m e cota de base 0 dá nós em Z = 3', () => {
    const z = zDosNos('lv_1', 0);
    expect(z.length).toBeGreaterThanOrEqual(2);
    expect(z.every((v) => v === 3)).toBe(true);
  });

  it('nível com elevação 3 m e cota de base 0,4 dá nós em Z = 3,4', () => {
    const z = zDosNos('lv_1', 0.4);
    expect(z.every((v) => v === 3.4)).toBe(true);
  });

  it('trocar de nível com manter cota não muda o Z; com manter deslocamento sobe 3 m', () => {
    const semMudanca = createEmptyProject();
    semMudanca.elements.gc_nivel = manualEm('lv_0', 0);
    applyElementLevel(semMudanca, { ids: ['gc_nivel'], levelId: 'lv_1', keep: 'elevation' });
    const zCota = guardaCaminhosRef(montarCenaGC(semMudanca), null, 1e-6).nos.filter((_, i) => i % 3 === 2);
    expect(zCota.every((v) => v === 0)).toBe(true);

    const sobe = createEmptyProject();
    sobe.elements.gc_nivel = manualEm('lv_0', 0);
    applyElementLevel(sobe, { ids: ['gc_nivel'], levelId: 'lv_1', keep: 'offset' });
    const zDesloc = guardaCaminhosRef(montarCenaGC(sobe), null, 1e-6).nos.filter((_, i) => i % 3 === 2);
    expect(zDesloc.every((v) => v === 3)).toBe(true);
  });
});
