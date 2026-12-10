import { beforeEach, describe, expect, it } from 'vitest';
import { familiaDaBiblioteca, isComponent, type Component } from '@hestia/model';
import { diagnosticarRede, ligacaoNoMundo, resolverComponente } from '@hestia/engine';
import { FAMILIA_ELETRODUTO, opcoesEletroduto } from './eletrodutoTool.ts';
import { extremosDoTubo } from './tuboGeometria.ts';
import { clickAt, makeEnv, tool } from './testEnv.ts';

/*
 * Eletroduto corrugado ORTOGONAL: o trecho flexível segue os eixos do mundo (horizontal/vertical, no plano e em altura) e a
 * flexibilidade é a curva de raio maior na mudança de direção, nunca uma diagonal livre. O rígido não muda: continua com os trechos
 * dele e a curva 90° do tipo.
 */

const CORRUGADO = 'fam_tigre_tigreflex_amarelo';
const CAIXA = 'fam_krona_eletrica_caixa_4x4';
const CURVA = 'fam_krona_eletrica_curva90';
const TUBO_RIGIDO = FAMILIA_ELETRODUTO;
type Ctx = ReturnType<typeof makeEnv>;

const comps = (ctx: Ctx): Component[] => Object.values(ctx.store.project.elements).filter(isComponent);
const trechos = (ctx: Ctx, fam = CORRUGADO): Component[] => comps(ctx).filter((c) => c.familyId === fam);
const eixosDoTrecho = (e: { a: readonly number[]; b: readonly number[] }): string[] => {
  const nomes = ['x', 'y', 'z'];
  const out: string[] = [];
  for (let i = 0; i < 3; i++) if (Math.abs((e.b[i] ?? 0) - (e.a[i] ?? 0)) > 1e-6) out.push(nomes[i] as string);
  return out;
};
const comprimentoDoTrecho = (e: { a: readonly number[]; b: readonly number[] }): number =>
  Math.hypot((e.b[0] ?? 0) - (e.a[0] ?? 0), (e.b[1] ?? 0) - (e.a[1] ?? 0), (e.b[2] ?? 0) - (e.a[2] ?? 0));
const avisosDeRede = (ctx: Ctx) => diagnosticarRede(ctx.store.project).filter((d) => ['conexao_afastada', 'incompativel', 'conexoes_coladas', 'conexao_invalida', 'curvatura_fechada'].includes(d.codigo));

function ambiente() {
  const ctx = makeEnv();
  const msgs: string[] = [];
  ctx.env.say = (m: string) => { msgs.push(m); };
  return { ctx, msgs, t: tool('eletroduto', ctx.env) };
}

/** Caixa 4×4 da Krona (família e instância); `rot` em graus. */
function caixa(ctx: Ctx, id: string, x: number, y: number, rot = 0): Component {
  const f = familiaDaBiblioteca(CAIXA);
  if (!f) throw new Error('caixa ausente');
  if (!ctx.store.project.componentFamilies?.[CAIXA]) ctx.store.exec({ type: 'upsertFamily', family: structuredClone(f) });
  const c = { id, kind: 'component', familyId: CAIXA, typeId: f.tipos[0]?.id ?? null, levelId: 'lv_0', x, y, z: 0.5, rotation: (rot * Math.PI) / 180, mirrored: false, values: { L: 100, A: 100, P: 50 }, mark: '' } as unknown as Component;
  ctx.store.exec({ type: 'addComponent', component: c });
  return ctx.store.project.elements[id] as Component;
}

/** Ponto (m) da entrada `lig` da instância `c`. */
function entrada(ctx: Ctx, c: Component, lig: string): { x: number; y: number; z: number } {
  const l = resolverComponente(ctx.store.project, c).ligacoes?.find((q) => q.id === lig);
  if (!l) throw new Error(`ligação ausente: ${lig}`);
  const [x, y, z] = ligacaoNoMundo(l, c).posicaoMundo;
  return { x, y, z };
}

beforeEach(() => {
  opcoesEletroduto.dn = 20;
  opcoesEletroduto.z = 0.5;
  opcoesEletroduto.declividade = 0;
  opcoesEletroduto.modoCota = 'subir_primeiro';
  opcoesEletroduto.familiaId = CORRUGADO;
});

describe('corrugado ortogonal entre pontos desalinhados', () => {
  it('no plano: dois trechos em eixos (um em X, um em Y), sem diagonal, tudo da família flexível', () => {
    const { ctx, t } = ambiente();
    clickAt(t, 0, 0);
    clickAt(t, 1, 1);
    const ts = trechos(ctx);
    expect(ts).toHaveLength(2);
    const ext = ts.map((c) => extremosDoTubo(ctx.store.project, c)!);
    for (const e of ext) expect(eixosDoTrecho(e)).toHaveLength(1);
    expect(ext.map(eixosDoTrecho).flat().sort()).toEqual(['x', 'y']);
    expect(ext.reduce((s, e) => s + comprimentoDoTrecho(e), 0)).toBeCloseTo(2, 6);
    // Nenhuma peça entra no canto: só os trechos corrugados existem.
    expect(comps(ctx).every((c) => c.familyId === CORRUGADO)).toBe(true);
    expect(avisosDeRede(ctx)).toEqual([]);
  });

  it('no plano e em altura: três trechos ortogonais (um vertical), nenhum inclinado, sem peça no canto', () => {
    const { ctx, t } = ambiente();
    clickAt(t, 0, 0);
    opcoesEletroduto.z = 1.5;
    clickAt(t, 1, 1);
    const ts = trechos(ctx);
    expect(ts).toHaveLength(3);
    const ext = ts.map((c) => extremosDoTubo(ctx.store.project, c)!);
    for (const e of ext) expect(eixosDoTrecho(e)).toHaveLength(1);
    expect(ext.map(eixosDoTrecho).flat().sort()).toEqual(['x', 'y', 'z']);
    expect(ext.reduce((s, e) => s + comprimentoDoTrecho(e), 0)).toBeCloseTo(3, 6);
    const zs = ext.flatMap((e) => [e.a[2], e.b[2]]);
    expect(Math.min(...zs)).toBeCloseTo(0.5, 6);
    expect(Math.max(...zs)).toBeCloseTo(1.5, 6);
    expect(avisosDeRede(ctx)).toEqual([]);
  });

  it('perna curta demais para a curva: bloqueia com o raio mínimo em vez de cair na diagonal', () => {
    const { ctx, msgs, t } = ambiente();
    // Sem captura nem grade: o ponto de 0,1 m é o pedido (não um encaixe); 0,1 m não cabe o raio de 120 mm do DN 20.
    ctx.env.options().snap = { enabled: false, grid: false, axis: false, faces: false, core: false, intersections: false, perpendicular: false, alignment: false };
    ctx.env.gridStep = () => 0;
    clickAt(t, 0, 0);
    clickAt(t, 1, 0.1);
    expect(trechos(ctx)).toHaveLength(0);
    expect(msgs.at(-1)).toContain('Bloqueado');
    expect(msgs.at(-1)).toContain('raio mínimo de curvatura');
  });
});

describe('rígido continua igual', () => {
  it('de uma caixa a outra em linha oblíqua: dois trechos ortogonais e a curva 90° da Krona no canto', () => {
    opcoesEletroduto.familiaId = TUBO_RIGIDO;
    const { ctx, t } = ambiente();
    const cx1 = caixa(ctx, 'cx1', 0, 0);
    const cx2 = caixa(ctx, 'cx2', 2.025, 1, 90);
    const p1 = entrada(ctx, cx1, 'd');
    const p2 = entrada(ctx, cx2, 'c');
    opcoesEletroduto.z = p1.z;
    clickAt(t, p1.x, p1.y);
    clickAt(t, p2.x, p2.y);
    const ts = trechos(ctx, TUBO_RIGIDO);
    expect(ts).toHaveLength(2);
    for (const c of ts) expect(eixosDoTrecho(extremosDoTubo(ctx.store.project, c)!)).toHaveLength(1);
    expect(comps(ctx).filter((c) => c.familyId === CURVA)).toHaveLength(1);
    expect(comps(ctx).filter((c) => c.familyId === CORRUGADO)).toHaveLength(0);
    expect(avisosDeRede(ctx)).toEqual([]);
  });
});
