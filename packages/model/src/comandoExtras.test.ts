import { describe, expect, it } from 'vitest';
import { createEmptyProject, type Component } from './index.ts';
import { ProjectStore } from './history.ts';
import { familiaDaBiblioteca } from './familia/index.ts';

/*
 * Ficha M56: `ComandoEletrico.interruptoresExtras` (paralelo e intermediário). Decisão: o campo é opcional e aditivo; a validação só
 * confere que os extras são componentes distintos, sem repetir o principal nem as luminárias; o tipo não é imposto pelo modelo
 * (os testes da M00 usam `paralelo` sem extras) e a limpeza ao excluir recalcula o tipo pelo número de interruptores que sobram.
 */

const comp = (id: string): Component =>
  ({ id, kind: 'component', familyId: 'fam_tomada', typeId: familiaDaBiblioteca('fam_tomada')!.tipos[0]!.id, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id }) as Component;

function cena(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t'));
  s.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca('fam_tomada')!) });
  for (const id of ['i1', 'i2', 'i3', 'l1', 'l2']) s.exec({ type: 'addComponent', component: comp(id) });
  return s;
}

const base = { id: 'k1', interruptorId: 'i1', luminariaIds: ['l1', 'l2'], tipo: 'paralelo' as const };

describe('M56: interruptoresExtras', () => {
  it('grava, desfaz e refaz um comando paralelo com interruptor extra', () => {
    const s = cena();
    s.exec({ type: 'addComandoEletrico', comando: { ...base, interruptoresExtras: ['i2'] } });
    expect(s.project.comandosEletricos!.k1!.interruptoresExtras).toEqual(['i2']);
    s.undo();
    expect('comandosEletricos' in s.project).toBe(false);
    s.redo();
    expect(s.project.comandosEletricos!.k1!.interruptoresExtras).toEqual(['i2']);
  });

  it('recusa extra inexistente, repetido, igual ao principal ou que seja luminária do comando', () => {
    const s = cena();
    expect(() => s.exec({ type: 'addComandoEletrico', comando: { ...base, interruptoresExtras: ['nada'] } })).toThrow(/Interruptor inexistente/);
    expect(() => s.exec({ type: 'addComandoEletrico', comando: { ...base, interruptoresExtras: ['i2', 'i2'] } })).toThrow(/repetido/);
    expect(() => s.exec({ type: 'addComandoEletrico', comando: { ...base, interruptoresExtras: ['i1'] } })).toThrow(/principal/);
    expect(() => s.exec({ type: 'addComandoEletrico', comando: { ...base, interruptoresExtras: ['l1'] } })).toThrow(/luminária/);
  });

  it('o update revalida os extras', () => {
    const s = cena();
    s.exec({ type: 'addComandoEletrico', comando: base });
    s.exec({ type: 'updateComandoEletrico', id: 'k1', patch: { interruptoresExtras: ['i2', 'i3'], tipo: 'intermediario' } });
    expect(s.project.comandosEletricos!.k1).toMatchObject({ tipo: 'intermediario', interruptoresExtras: ['i2', 'i3'] });
    expect(() => s.exec({ type: 'updateComandoEletrico', id: 'k1', patch: { interruptoresExtras: ['i1'] } })).toThrow(/principal/);
  });

  it('excluir um extra tira da lista e recalcula o tipo; sem extras o campo some', () => {
    const s = cena();
    s.exec({ type: 'addComandoEletrico', comando: { ...base, tipo: 'intermediario', interruptoresExtras: ['i2', 'i3'] } });
    s.exec({ type: 'deleteElements', ids: ['i3'] });
    expect(s.project.comandosEletricos!.k1).toMatchObject({ tipo: 'paralelo', interruptoresExtras: ['i2'] });
    s.exec({ type: 'deleteElements', ids: ['i2'] });
    const k = s.project.comandosEletricos!.k1!;
    expect(k.tipo).toBe('simples');
    expect('interruptoresExtras' in k).toBe(false);
  });

  it('excluir o principal ainda apaga o comando', () => {
    const s = cena();
    s.exec({ type: 'addComandoEletrico', comando: { ...base, interruptoresExtras: ['i2'] } });
    s.exec({ type: 'deleteElements', ids: ['i1'] });
    expect('comandosEletricos' in s.project).toBe(false);
  });
});
