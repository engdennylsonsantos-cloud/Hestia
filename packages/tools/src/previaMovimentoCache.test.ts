import { familiaDaBiblioteca, makeFloor, ProjectStore, createEmptyProject } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { contextoDeCapturaDePlanta } from './base.ts';
import type { InferContext } from './infer.ts';
import { regrasDoDominio, type ContextoTraco } from './tuboApoio.ts';
import { TuboTool } from './tuboTool.ts';
import type { PontoTubo } from './tuboGeometria.ts';
import { makeEnv } from './testEnv.ts';

/*
 * Previsão de movimento das ferramentas de traçado/contorno: a base da captura (pisos, aberturas, componentes, CAD) é
 * memoizada por versão do projeto; as regras de ligação do domínio são memoizadas por projeto; e a conferência de um
 * trecho já calculado não refaz a rota quando o cursor cai no mesmo trecho (mesmos pontos/opções).
 */

function projetoComPiso(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t'));
  s.exec({
    type: 'addFloor',
    floor: makeFloor({ id: 'f1', typeId: 'ft_ceram', levelId: 'lv_0', boundary: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] }),
  });
  return s;
}

describe('cache da prévia das ferramentas de movimento', () => {
  it('a base da captura da planta devolve os mesmos arrays no mesmo projeto e recria em projeto novo', () => {
    const store = projetoComPiso();
    const ctx = makeEnv(store);
    const a: InferContext = contextoDeCapturaDePlanta(ctx.env, 'eletroduto');
    const b: InferContext = contextoDeCapturaDePlanta(ctx.env, 'eletroduto');
    expect(a.extraPoints).toBe(b.extraPoints);
    expect(a.extraSegments).toBe(b.extraSegments);
    expect(a.indexed).toBe(b.indexed);
    expect(a.cad).toBe(b.cad);
    expect(a.extraPoints!.length).toBeGreaterThan(0);
    expect(a.extraSegments!.length).toBeGreaterThan(0);
    store.exec({ type: 'updateElements', ids: ['f1'], patch: { boundary: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 3 }, { x: 0, y: 3 }] } });
    const depois = contextoDeCapturaDePlanta(makeEnv(store).env, 'eletroduto');
    expect(depois.extraPoints).not.toBe(a.extraPoints);
  });

  it('regras de ligação do domínio são reaproveitadas no mesmo projeto', () => {
    const p = createEmptyProject('t');
    const fam = familiaDaBiblioteca('fam_eletrica_tubo_corte');
    if (!fam) throw new Error('família ausente');
    const contexto = { familia: fam, pontas: { inicio: { dominio: 'eletroduto' }, fim: { dominio: 'eletroduto' } } } as unknown as ContextoTraco;
    const r1 = regrasDoDominio(contexto, p, 20);
    const r2 = regrasDoDominio(contexto, p, 20);
    expect(r2).toBe(r1);
    expect(r1).not.toBeNull();
  });

  it('o mesmo trecho devolve a mesma verificação (não refaz a rota) e outro trecho recalcula', () => {
    const ctx = makeEnv();
    const t = new TuboTool(ctx.env);
    t.start();
    const a: PontoTubo = { xyz: [0, 0, 0.5], alvo: null };
    const b: PontoTubo = { xyz: [2, 0, 0.5], alvo: null };
    const v1 = t.verificarRota(a, b, []);
    const v2 = t.verificarRota(a, { xyz: [2, 0, 0.5], alvo: null }, []);
    expect(v1).not.toBeNull();
    expect(v2).toBe(v1);
    const v3 = t.verificarRota(a, { xyz: [3, 0, 0.5], alvo: null }, []);
    expect(v3).not.toBe(v1);
    expect(v1?.pts[1]?.xyz[0]).toBe(2);
    expect(v3?.pts[1]?.xyz[0]).toBe(3);
  });
});
