import { describe, expect, it } from 'vitest';
import { createEmptyProject, FAMILIA_ARMARIO, makeLevel, type Component, type Familia, type Ligacao } from '@hestia/model';
import { mundoParaVista, pontoDaVista, quadroDaVista, snapsMepNaVista, vistaParaMundo } from './planoVista.ts';
import { makeEnv } from './testEnv.ts';
import { FAMILIA_TUBO_PADRAO } from './tuboTool.ts';
import type { SectionToolContext } from './types.ts';

const lig = (id: string, posicao: [string, string, string], direcao: [string, string, string]): Ligacao => ({
  id,
  nome: id,
  dominio: 'esgoto',
  secao: 'redonda',
  posicao,
  direcao,
  diametro: 'DN',
  fluxo: 'ambos',
});

const FAMILIA_TUBO: Familia = {
  ...structuredClone(FAMILIA_ARMARIO),
  id: FAMILIA_TUBO_PADRAO,
  nome: 'Tubo reto',
  categoria: 'tubulacao',
  pecas: [],
  ferragens: [],
  conectores: [],
  planos: [],
  escolhas: [],
  tipos: [],
  tipoPadrao: undefined,
  parametros: [
    ...FAMILIA_ARMARIO.parametros.filter((q) => ['L', 'A', 'P'].includes(q.id)).map((q) => (q.id === 'L' ? ({ id: 'L', nome: 'Comprimento', tipo: 'comprimento', escopo: 'instancia', padrao: 1000 } as const) : q)),
    { id: 'DN', nome: 'DN', tipo: 'comprimento', escopo: 'instancia', padrao: 50 },
  ],
  corpos: [],
  ligacoes: [lig('ini', ['0', '0', '0'], ['0', '0', '-1']), lig('fim', ['0', '0', 'L'], ['0', '0', '1'])],
};

function secCtx(line: { a: { x: number; y: number }; b: { x: number; y: number }; depth: number }, elevation = false, hidden = new Set<string>()): SectionToolContext {
  return {
    id: 'sec_1',
    annotations: () => ({ dimensions: [], texts: [], detailLines: [], detailRegions: [], filledRegions: [], tags: [] }),
    setAnnotations: () => {},
    inferContext: () => ({ project: createEmptyProject(), levelId: 'l1', mpp: 0.01, gridStep: 0.5, orthoLock: false, polar: false }),
    line,
    elevation,
    hidden: () => hidden,
    result: () => ({ length: 10, zMin: -1, zMax: 5, cut: [], silhouette: [], beyond: [], openings: [], membranes: [], levels: [] }),
  };
}

describe('M20 — planoVista ((t, z) <-> mundo e snaps MEP)', () => {
  it('converte ida e volta entre mundo e vista em corte normal e elevação lateral', () => {
    const qCorte = quadroDaVista({ a: { x: 2, y: 5 }, b: { x: 12, y: 5 }, depth: 4 }, false);
    const w1 = vistaParaMundo(qCorte, 3.5, 1.8, 1.2);
    expect(w1[0]).toBeCloseTo(5.5, 6);
    expect(w1[1]).toBeCloseTo(6.2, 6);
    expect(w1[2]).toBeCloseTo(1.8, 6);
    const vCorte = mundoParaVista(qCorte, w1);
    expect(vCorte.t).toBeCloseTo(3.5, 6);
    expect(vCorte.z).toBeCloseTo(1.8, 6);
    expect(vCorte.prof).toBeCloseTo(1.2, 6);

    // Elevação lateral ao longo de +Y: d = (0, 1), n = (-1, 0)
    const qElev = quadroDaVista({ a: { x: 10, y: 0 }, b: { x: 10, y: 8 }, depth: 6 }, true);
    const w2 = vistaParaMundo(qElev, 2.5, 2.2, 3.0);
    expect(w2[0]).toBeCloseTo(7.0, 6);
    expect(w2[1]).toBeCloseTo(2.5, 6);
    expect(w2[2]).toBeCloseTo(2.2, 6);
    const volta = mundoParaVista(qElev, w2);
    expect(volta.t).toBeCloseTo(2.5, 6);
    expect(volta.z).toBeCloseTo(2.2, 6);
    expect(volta.prof).toBeCloseTo(3.0, 6);
  });

  it('resolve profundidade por corte (0), campo digitável, seleção em elevação, último ponto e snap de porta', () => {
    const ctx = makeEnv();
    ctx.store.exec({ type: 'upsertFamily', family: structuredClone(FAMILIA_TUBO) });
    const tubo: Component = {
      id: 't1',
      kind: 'component',
      familyId: FAMILIA_TUBO_PADRAO,
      typeId: null,
      levelId: ctx.env.levelId(),
      x: 4,
      y: 7.4,
      z: 0.5,
      rotation: 0,
      inclinacao: [0, 0],
      mirrored: false,
      values: { L: 2000, DN: 50 },
      mark: '',
      order: 0,
    };
    ctx.store.exec({ type: 'addComponent', component: tubo });

    const line = { a: { x: 0, y: 5 }, b: { x: 10, y: 5 }, depth: 4 };
    let sec = secCtx(line, false);
    const env = { ...ctx.env, section: () => sec };

    // Corte livre cai em profundidade 0 (no plano do corte)
    const livre = pontoDaVista(env, { x: 1.5, y: 1.0 });
    expect(livre.emSecao).toBe(true);
    expect(livre.prof).toBeCloseTo(0, 6);
    expect(livre.y).toBeCloseTo(5, 6);

    // Perto da porta superior do tubo (t=4, z=2.5, prof=2.4) herda a profundidade exata da porta
    const naPorta = pontoDaVista(env, { x: 4.02, y: 2.49 });
    expect(naPorta.portaSnap?.componentId).toBe('t1');
    expect(naPorta.prof).toBeCloseTo(2.4, 6);
    expect(naPorta.z).toBeCloseTo(2.5, 6);

    // Elevação com tubo selecionado herda a profundidade do tubo (2.4 m)
    sec = secCtx(line, true);
    env.setSelection(['t1']);
    const pelaSel = pontoDaVista(env, { x: 7.0, y: 1.2 });
    expect(pelaSel.prof).toBeCloseTo(2.4, 6);

    // Campo vistaProfundidade na barra sobrescreve seleção
    env.options().vistaProfundidade = 1.75;
    const peloCampo = pontoDaVista(env, { x: 7.0, y: 1.2 });
    expect(peloCampo.prof).toBeCloseTo(1.75, 6);
    expect(peloCampo.y).toBeCloseTo(6.75, 6);
  });

  it('projeta snaps MEP (portas abertas e eixo de tubo) e filtra ocultos', () => {
    const p = createEmptyProject();
    const lv = makeLevel({ id: 'l1', name: 'P1', elevation: 0 });
    p.levels = [lv];
    p.componentFamilies = { [FAMILIA_TUBO_PADRAO]: structuredClone(FAMILIA_TUBO) };
    p.elements.t1 = {
      id: 't1',
      kind: 'component',
      familyId: FAMILIA_TUBO_PADRAO,
      typeId: null,
      levelId: 'l1',
      x: 3,
      y: 6,
      z: 0,
      rotation: 0,
      inclinacao: [Math.PI / 2, 0],
      mirrored: false,
      values: { L: 2000, DN: 50 },
      mark: '',
      order: 0,
    };
    const line = { a: { x: 0, y: 4 }, b: { x: 10, y: 4 }, depth: 5 };
    const vis = snapsMepNaVista(p, line);
    expect(vis.points.some((q) => q.kind === 'endpoint' && Math.abs(q.x - 3) < 1e-6)).toBe(true);
    expect(vis.points.some((q) => q.kind === 'midpoint' && Math.abs(q.x - 4) < 1e-6)).toBe(true);
    expect(vis.segments).toHaveLength(1);

    const oculto = snapsMepNaVista(p, line, new Set(['t1']));
    expect(oculto.points).toHaveLength(0);
    expect(oculto.segments).toHaveLength(0);
  });
});
