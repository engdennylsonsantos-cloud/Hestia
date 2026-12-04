import { describe, expect, it } from 'vitest';
import { createEmptyProject, isWall, makeLevel, ProjectStore, wallBaseElevation, wallTopElevation, type Wall } from '@hestia/model';
import { clickAt, makeEnv, tool } from './testEnv.ts';
import { effectiveWallTop, resetWallPlacementOptions } from './wallPlacement.ts';

/** Térreo 0, 2º 3, 3º 6 e 4º 9 (cenários A–K). */
function projeto(): ProjectStore {
  const p = createEmptyProject();
  p.levels = [
    ...p.levels,
    makeLevel({ id: 'lv_2', name: '3º', elevation: 6 }),
    makeLevel({ id: 'lv_3', name: '4º', elevation: 9 }),
  ];
  return new ProjectStore(p);
}

const paredes = (s: ProjectStore): Wall[] => Object.values(s.project.elements).filter(isWall);

function desenhar(
  store: ProjectStore,
  levelId: string,
  opcoes: Record<string, unknown>,
  a: [number, number],
  b: [number, number],
) {
  const ctx = makeEnv(store, { levelId });
  Object.assign(ctx.options, opcoes);
  const w = tool('wall', ctx.env);
  clickAt(w, a[0], a[1]);
  clickAt(w, b[0], b[1]);
  w.cancel();
  return ctx;
}

describe('paleta de criação sem estado fantasma (P3, D1)', () => {
  it('A: topo "Até 3º" na planta do 2º cria 3,0 a 6,0', () => {
    const s = projeto();
    desenhar(s, 'lv_1', { wallTopLevelId: 'lv_2' }, [0, 0], [4, 0]);
    const [w] = paredes(s);
    expect(w).toMatchObject({ levelId: 'lv_1', topLevelId: 'lv_2', topOffset: 0 });
    expect(wallBaseElevation(s.project, w!)).toBe(3);
    expect(wallTopElevation(s.project, w!)).toBe(6);
  });

  it('E: topo herdado do próprio 3º é ignorado e a parede sai sem conexão com 2,8 m', () => {
    const s = projeto();
    desenhar(s, 'lv_2', { wallTopLevelId: 'lv_2' }, [0, 0], [4, 0]);
    const [w] = paredes(s);
    expect(w).toMatchObject({ levelId: 'lv_2', topLevelId: null, topOffset: 0, height: 2.8 });
    expect(wallBaseElevation(s.project, w!)).toBe(6);
    expect(wallTopElevation(s.project, w!)).toBe(8.8);
  });

  it('F: topo em nível abaixo do 3º também volta ao padrão sem conexão', () => {
    const s = projeto();
    desenhar(s, 'lv_2', { wallTopLevelId: 'lv_1' }, [0, 0], [4, 0]);
    const [w] = paredes(s);
    expect(w!.topLevelId).toBeNull();
    expect(wallTopElevation(s.project, w!)).toBe(8.8);
  });

  it('effectiveWallTop mantém o nível válido e descarta o inválido', () => {
    const s = projeto();
    expect(effectiveWallTop({ wallTopLevelId: 'lv_2', wallTopOffset: 0.5, wallHeight: 2.8 }, s.project, 'lv_1', 0)).toEqual({ topLevelId: 'lv_2', topOffset: 0.5 });
    expect(effectiveWallTop({ wallTopLevelId: 'lv_1', wallHeight: 2.8 }, s.project, 'lv_1', 0)).toEqual({ topLevelId: null, topOffset: 0 });
    expect(effectiveWallTop({ wallTopLevelId: 'lv_x', wallHeight: 2.8 }, s.project, 'lv_1', 0)).toEqual({ topLevelId: null, topOffset: 0 });
  });

  it('resetWallPlacementOptions reinicia topo, deslocamento do topo e da base ao trocar de planta', () => {
    const o = makeEnv().options;
    Object.assign(o, { wallTopLevelId: 'lv_2', wallTopOffset: 0.5, wallBaseOffset: -0.2 });
    const r = resetWallPlacementOptions(o);
    expect(r).toMatchObject({ wallTopLevelId: null, wallTopOffset: 0, wallBaseOffset: 0 });
    expect(o.wallTopLevelId).toBe('lv_2');
  });
});

describe('trava de sobreposição por faixa de cota (P6, cenários G e H)', () => {
  it('G: paredes empilhadas Térreo→2º e 2º→3º no mesmo eixo são aceitas', () => {
    const s = projeto();
    desenhar(s, 'lv_0', { wallTopLevelId: 'lv_1' }, [0, 0], [4, 0]);
    desenhar(s, 'lv_1', { wallTopLevelId: 'lv_2' }, [0, 0], [4, 0]);
    expect(paredes(s)).toHaveLength(2);
  });

  it('H: a terceira parede sobreposta em altura no mesmo eixo é recusada', () => {
    const s = projeto();
    desenhar(s, 'lv_0', { wallTopLevelId: 'lv_1' }, [0, 0], [4, 0]);
    desenhar(s, 'lv_1', { wallTopLevelId: 'lv_2' }, [0, 0], [4, 0]);
    const ctx = desenhar(s, 'lv_1', { wallTopLevelId: 'lv_2' }, [0, 0], [4, 0]);
    expect(paredes(s)).toHaveLength(2);
    expect(ctx.alertas().join(' ')).toContain('em cima da parede');
  });

  it('G: parede 0..3 e base 3..6 no mesmo nível e eixo também convivem', () => {
    const s = projeto();
    desenhar(s, 'lv_0', { wallHeight: 3 }, [0, 0], [4, 0]);
    desenhar(s, 'lv_0', { wallBaseOffset: 3, wallHeight: 3 }, [0, 0], [4, 0]);
    expect(paredes(s)).toHaveLength(2);
  });
});
