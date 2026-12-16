import { describe, expect, it } from 'vitest';
import { isBrise, type Brise, type Project } from '@hestia/model';
import { pickBriseAt } from './brisePick.ts';
import { tool } from './testEnv.ts';
import { makeEnv, P, clickAt } from './testEnv.ts';

const brises = (p: Pick<Project, 'elements'>): Brise[] => Object.values(p.elements).filter(isBrise);

describe('ferramenta Brise por linha', () => {
  it('dois cliques criam o brise no nível ativo, com o tipo padrão, em um passo de desfazer', () => {
    const { store, env, sel } = makeEnv();
    const t = tool('brise', env);
    clickAt(t, 0, 0);
    clickAt(t, 4, 0);
    const [b] = brises(store.project);
    expect(b).toBeDefined();
    expect(b!.kind).toBe('brise');
    expect(b!.levelId).toBe('lv_0');
    expect(b!.typeId).toBe('brise_ripado_vertical');
    expect(b!.a).toEqual({ x: 0, y: 0 });
    expect(b!.b).toEqual({ x: 4, y: 0 });
    expect(b!.cotaBase).toBe(0);
    expect(b!.altura).toBeNull();
    expect(b!.afastamento).toBeNull();
    expect(sel()).toEqual([b!.id]);
    expect(store.undoLabel).toBe('Criar brise');
    store.undo();
    expect(brises(store.project)).toHaveLength(0);
    store.redo();
    expect(brises(store.project)).toHaveLength(1);
  });

  it('usa o tipo escolhido nas opções e aceita comprimento digitado', () => {
    const { store, env, options } = makeEnv();
    options.briseTypeId = 'brise_ripado_horizontal';
    const t = tool('brise', env);
    clickAt(t, 0, 0);
    t.move(P(0, 3));
    expect(t.type!('2,5')).toBe(true);
    const [b] = brises(store.project);
    expect(b!.typeId).toBe('brise_ripado_horizontal');
    expect(b!.a).toEqual({ x: 0, y: 0 });
    expect(b!.b.x).toBeCloseTo(0, 9);
    expect(b!.b.y).toBeCloseTo(2.5, 9);
  });

  it('a prévia de planta e a de 3D mostram as peças do painel sem gravar', () => {
    const { store, env } = makeEnv();
    const t = tool('brise', env);
    clickAt(t, 0, 0);
    t.move(P(4, 0));
    expect(t.preview().length).toBeGreaterThan(0);
    expect(t.preview3d!().length).toBeGreaterThan(0);
    expect(brises(store.project)).toHaveLength(0);
  });

  it('o brise é encontrado pelo desenho em planta e some quando oculto', () => {
    const { store, env } = makeEnv();
    const t = tool('brise', env);
    clickAt(t, 0, 0);
    clickAt(t, 4, 0);
    const [b] = brises(store.project);
    expect(pickBriseAt(store.project, 'lv_0', { x: 2, y: 0.15 }, 0.01)).toBe(b!.id);
    expect(pickBriseAt(store.project, 'lv_0', { x: 2, y: 0.15 }, 0.01, new Set([b!.id]))).toBeNull();
  });
});
