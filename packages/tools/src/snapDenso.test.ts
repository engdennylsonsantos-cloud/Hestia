import { beforeAll, describe, expect, it } from 'vitest';
import { dist } from '@hestia/geom';
import { applyCommand as aplicar, createEmptyProject, FAMILIA_ARMARIO, familiaDaBiblioteca, type Component, type Familia, type Id, type Project } from '@hestia/model';
import { infer, type InferContext, type SnapStats } from './infer.ts';
import { moveisSnapIndex, type SnapIndexado } from './moveisSnapPlanta.ts';

/**
 * Captura perto de SÍMBOLOS DENSOS (aspersor, extintor, luminária, ralo, chuveiro, bloco de emergência).
 *
 * A vistoria de desempenho de 11/12 mediu de 5 a 195 s ao passar o cursor perto desses símbolos: cada um tem centenas
 * de vértices (contornos elípticos amostrados) e, com os cruzamentos de alinhamento, a consulta chegava a dezenas de
 * milhares de candidatos. O `bestOf` ainda deduplicava com `list.some` (O(n²)) e ordenava todos antes de filtrar.
 *
 * Este teste é determinístico no que importa: conta os candidatos gerados e exige um teto por movimento do cursor. O
 * tempo tem limite FOLGADO (o defeito original levava mais de 1 s por consulta; aqui são poucos ms), só para pegar uma
 * regressão de ordem de grandeza sem depender do relógio.
 */

/** Família mínima (um bloco de 50 mm): 2993 elementos comuns completam os 3000 sem competir com o cursor. */
function familiaSimples(): Familia {
  const f = structuredClone(FAMILIA_ARMARIO) as Familia;
  Object.assign(f, {
    id: 'fam_snap_denso_min',
    parametros: f.parametros.filter((q) => ['L', 'A', 'P'].includes(q.id)),
    planos: [],
    aninhados: [],
    ferragens: [],
    tipos: [],
    tipoPadrao: undefined,
    caixaria: undefined,
    conectores: undefined,
    escolhas: undefined,
    pecas: [{ id: 'pe', nome: 'pe', papel: 'bloco', eixo: 'z', origem: ['350', '350', '0'], tamanho: ['50', '50'], espessura: '700' }],
  });
  return f;
}

const DENSOS = [
  'fam_inc_sprinkler_pendente',
  'fam_inc_extintor_co2',
  'fam_luminaria_teto',
  'fam_ralo',
  'fam_luz_plafon',
  'fam_inc_bloco_emergencia',
  'fam_inc_central_alarme',
];

/** Projeto com 3000 elementos: os símbolos densos amontoados no cursor e o resto numa grade afastada. */
function cena(): Project {
  const p = createEmptyProject('snap-denso');
  aplicar(p, { type: 'upsertFamily', family: familiaSimples() });
  const densas = DENSOS.map((id) => familiaDaBiblioteca(id)).filter((f): f is Familia => f !== undefined);
  for (const f of densas) aplicar(p, { type: 'upsertFamily', family: structuredClone(f) });
  const lv = p.levels[0]!.id;
  const comp = (id: string, familyId: string, x: number, y: number, ordem: number): Component => ({ id, kind: 'component', familyId, typeId: null, levelId: lv, order: ordem, x, y, z: 0, rotation: 0, mirrored: false, mark: id } as Component);
  densas.forEach((f, i) => {
    p.elements[`d${i}`] = comp(`d${i}`, f.id, 1 + (i % 3) * 0.008, 1 + Math.floor(i / 3) * 0.008, i + 1);
  });
  for (let i = 0; i < 2993; i++) p.elements[`c${i}`] = comp(`c${i}`, 'fam_snap_denso_min', (i % 60) * 0.5, Math.floor(i / 60) * 0.5, 100 + i);
  return p;
}

describe('captura perto de símbolo denso (aspersor, luminária, ralo...)', () => {
  let p: Project;
  let lv: Id;
  let ix: SnapIndexado;

  beforeAll(() => {
    p = cena();
    lv = p.levels[0]!.id;
    ix = moveisSnapIndex(p, lv);
  });

  /** Consulta como as ferramentas montam em `ToolBase.ctx`: índice dos componentes e a lista de extras (mesmo vazia). */
  const em = (x: number, y: number, extra: Partial<InferContext> = {}) =>
    infer({ x, y }, { project: p, levelId: lv, mpp: 0.005, gridStep: 0.1, indexed: [ix], extraPoints: [], extraSegments: [], ...extra });

  it('não perde a captura no símbolo: o cursor continua achando o ponto do componente', () => {
    const r = em(1.002, 1.002);
    expect(r.kind).not.toBe('none');
    expect(r.hostId).toMatch(/^d[0-6]$/);
    expect(dist(r.point, { x: 1.002, y: 1.002 })).toBeLessThanOrEqual(0.05);
  });

  it('300 movimentos perto dos símbolos: no máximo 400 candidatos por consulta e busca rápida', () => {
    const stats: SnapStats = { candidates: 0, ranked: 0 };
    let maxCandidatos = 0;
    const t0 = performance.now();
    for (let k = 0; k < 300; k++) {
      // Varredura determinística em volta do amontoado (passos de 6 mm, sem relógio nem sorteio).
      const x = 0.97 + (k % 15) * 0.006;
      const y = 0.97 + (Math.floor(k / 15) % 15) * 0.006;
      em(x, y, { stats });
      expect(stats.candidates, `cursor (${x.toFixed(3)}, ${y.toFixed(3)})`).toBeGreaterThan(0);
      maxCandidatos = Math.max(maxCandidatos, stats.candidates);
    }
    const ms = performance.now() - t0;
    // Teto determinístico (o valor real fica perto de 170). O tempo é só uma guarda folgada de ordem de grandeza: o
    // defeito original levava mais de 1 s por consulta (300 movimentos = minutos).
    expect(maxCandidatos).toBeLessThanOrEqual(400);
    expect(ms).toBeLessThan(9000);
  }, 30_000);
});
