// Parede cortina com kernel wasm (CPU): porta em módulos inteiros + bandeira (ficha d10-cortina), desenho/símbolo da
// porta (puxador, perfil, planta e elevação), correr/pivotante grandes, vizinhas, perfis/vidro estrutural e módulo regular.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import {
  createEmptyProject,
  makeLevel,
  makeWall,
  openingLineConvention,
  ProjectStore,
  resolverParede,
  type Command,
  type CurtainSpec,
  type GridAxisSpec,
  type OpeningType,
  type Project,
  type WallType,
} from '@hestia/model';
import { instalarDespachoKernel, removerDespachoKernel } from './kernelDespacho.ts';
import { definirGerenciadorDaCortina, servicoCortina } from './kernelCortinaServico.ts';
import { FLAGS_CELULA } from './kernelCortinaTabelas.ts';
import { esquadriasDaCortina, modeloDaEsquadriaCortina } from './cortinaEsquadrias.ts';
import { entradaCortinaDoProjeto } from './cortinaProjeto.ts';
import { openingPlanPaths } from './openingPlan.ts';
import { openingLinePaths } from './openingLines.ts';
import { computeSection } from './section.ts';
import { especCortinaTeste, tipoCortinaTeste } from './fixtureCortina.ts';

const TOL = 0.001;

beforeAll(async () => {
  const ger = await GerenciadorKernelV2.dosBytes(readFileSync(new URL('../../geom/assets/geom_wasm.wasm', import.meta.url)));
  instalarDespachoKernel({ gerenciador: () => ger, config: () => ({ fatiaA: true, fatiaB: true, sombra: false }) });
  definirGerenciadorDaCortina(() => ger);
});
afterAll(() => {
  definirGerenciadorDaCortina(() => null);
  removerDespachoKernel();
});

interface Cena {
  u?: GridAxisSpec;
  v?: GridAxisSpec;
  L?: number;
  H?: number;
  spec?: Partial<CurtainSpec>;
}

function cena(c: Cena = {}): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  const spec = especCortinaTeste({
    u: c.u ?? { mode: 'fixedNumber', count: 6 },
    v: c.v ?? { mode: 'manual', positions: [2.4], anchor: 'start' },
    ...c.spec,
  });
  s.exec({ type: 'upsertWallType', wallType: tipoCortinaTeste(spec) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'ct1', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: c.L ?? 7.8, y: 0 }, height: c.H ?? 3 }) });
  return s;
}

const tipoDe = (p: Project, base: string, id: string, over: Partial<OpeningType>): OpeningType => ({ ...(p.openingTypes[base] as OpeningType), id, ...over });

function colocar(s: ProjectStore, openingTypeId: string, over: Partial<Extract<Command, { type: 'setCellOpening' }>> = {}): void {
  s.exec({ type: 'setCellOpening', wallId: 'ct1', i: 1, j: 0, openingTypeId, flipHand: false, flipFacing: false, mark: 'T', fit: 'grid', align: 'center', fundir: false, ...over });
}

function vao(p: Project) {
  const e = esquadriasDaCortina(p);
  expect(e, 'uma esquadria no kernel').toHaveLength(1);
  const q = e[0]!.porta;
  return { s0: q.s0, s1: q.s1, z0: q.z0, z1: q.z1, largura: q.s1 - q.s0, altura: q.z1 - q.z0, esq: e[0]! };
}

function trechosVisiveis(p: Project, eixo: 'u' | 'v', pos: number): Array<{ de: number; ate: number }> {
  const g = servicoCortina().grade(p, 'lv_0')?.get('ct1');
  expect(g, 'grade do kernel').toBeTruthy();
  const nu = g!.linhas.filter((l) => l.eixo === 'u').length + 1;
  const linha = g!.linhas.find((l) => l.eixo === eixo && Math.abs(l.pos - pos) < TOL);
  expect(linha, `linha ${eixo} em ${pos}`).toBeTruthy();
  const global = eixo === 'u' ? linha!.indice : nu + 1 + linha!.indice;
  return g!.segmentos.filter((sg) => sg.linha === global && !sg.removido).map((sg) => ({ de: sg.de, ate: sg.ate }));
}

describe('porta no tamanho do tipo, com a sobra em vidro fixo (fit grid)', () => {
  it('porta de 0,90 m fica com 0,90 m no centro do módulo, com travessa só sobre ela', () => {
    const s = cena();
    s.exec({ type: 'upsertOpeningType', openingType: tipoDe(s.project, 'ot_p80', 'ot_p09', { width: 0.9, height: 2.1, sill: 0, leaves: 1, plan: 'swing' }) });
    colocar(s, 'ot_p09', { i: 1, j: 0 });
    const v = vao(s.project);
    // Coluna 1 (1,3 a 2,6 m), centro em 1,95 m.
    expect(v.s0).toBeCloseTo(1.5, 3);
    expect(v.s1).toBeCloseTo(2.4, 3);
    expect(v.largura).toBeCloseTo(0.9, 3);
    expect(v.z0).toBeCloseTo(0, 6);
    expect(v.altura).toBeCloseTo(2.1, 3);
    // Travessa em 2,125 m só entre os montantes da porta, 1,471 a 2,429 m (nada atravessa a vidraça inteira).
    const t = trechosVisiveis(s.project, 'v', 2.125);
    expect(t).toHaveLength(1);
    expect(t[0]!.de).toBeCloseTo(1.471, 3);
    expect(t[0]!.ate).toBeCloseTo(2.429, 3);
    // A bandeira acima (2,125..2,4 m) é painel fixo, não esquadria.
    const g = servicoCortina().grade(s.project, 'lv_0')?.get('ct1');
    const celBandeira = (g?.celulas ?? []).find((c) => c.s0 <= 1.95 && 1.95 <= c.s1 && c.z0 <= 2.3 && 2.3 <= c.z1);
    expect(celBandeira).toBeTruthy();
    expect((celBandeira!.flags & FLAGS_CELULA.esquadria) !== 0).toBe(false);
  });

  it('porta dupla de 1,80 m funde dois módulos, com a sobra fixa à direita e a divisória interna removida nas fileiras da porta', () => {
    const s = cena();
    s.exec({ type: 'upsertOpeningType', openingType: tipoDe(s.project, 'ot_p160', 'ot_p18', { width: 1.8, height: 2.1, sill: 0, leaves: 2, plan: 'double' }) });
    colocar(s, 'ot_p18', { i: 2, j: 0, align: 'start' });
    const v = vao(s.project);
    expect(v.s0).toBeCloseTo(2.629, 3);
    expect(v.s1).toBeCloseTo(4.429, 3);
    expect(v.largura).toBeCloseTo(1.8, 3);
    expect(v.altura).toBeCloseTo(2.1, 3);
    const t = trechosVisiveis(s.project, 'v', 2.125);
    expect(t.length).toBeGreaterThan(0);
    expect(Math.min(...t.map((q) => q.de))).toBeCloseTo(2.6, 3);
    expect(Math.max(...t.map((q) => q.ate))).toBeCloseTo(4.458, 3);
    expect(t.every((q) => q.de >= 2.6 - TOL && q.ate <= 4.458 + TOL)).toBe(true);
    // A divisória de 3,9 m não tem trecho visível na altura da porta.
    const div = trechosVisiveis(s.project, 'u', 3.9);
    expect(div.some((q) => q.de < 2.1 && q.ate > 0.1)).toBe(false);
  });

  it('portas em células vizinhas convivem: as duas saem no kernel e a travessa cobre as duas', () => {
    const s = cena({ u: { mode: 'fixedNumber', count: 4 }, L: 4, v: { mode: 'manual', positions: [2.4], anchor: 'start' } });
    s.exec({ type: 'upsertOpeningType', openingType: tipoDe(s.project, 'ot_p80', 'ot_p08', { width: 0.8, height: 2.1, sill: 0, leaves: 1, plan: 'swing' }) });
    colocar(s, 'ot_p08', { i: 1, j: 0 });
    colocar(s, 'ot_p08', { i: 2, j: 0, mark: 'V' });
    const es = esquadriasDaCortina(s.project);
    expect(es).toHaveLength(2);
    const t = trechosVisiveis(s.project, 'v', 2.125);
    expect(t.length).toBeGreaterThan(0);
    expect(Math.min(...t.map((q) => q.de))).toBeCloseTo(1, 3);
    expect(Math.max(...t.map((q) => q.ate))).toBeCloseTo(3, 3);
    expect(t.every((q) => q.de >= 1 - TOL && q.ate <= 3 + TOL)).toBe(true);
  });
});

describe('desenho e símbolo da porta na cortina (puxador, perfil, planta e elevação; correr e pivotante grandes)', () => {
  it('porta de giro de vidro da cortina: puxador, perfil robusto, símbolo em planta e linhas de abertura em elevação', () => {
    const s = cena({ u: { mode: 'fixedNumber', count: 4 }, L: 4, v: { mode: 'manual', positions: [2.4], anchor: 'start' } });
    colocar(s, 'ot_cortina_pgiro_vidro_90x210', { i: 1, j: 0 });
    const v = vao(s.project);
    const m = modeloDaEsquadriaCortina(s.project, v.esq);
    const handles = m.parts.filter((x) => x.role === 'handle');
    expect(handles.length).toBeGreaterThan(0);
    expect(handles.some((x) => x.id.includes('pull-bar'))).toBe(true);
    const molduras = m.parts.filter((x) => x.role === 'leaf' && x.id.includes('left'));
    expect(molduras.length).toBeGreaterThan(0);
    expect(Math.max(...molduras.map((x) => x.box.t1 - x.box.t0))).toBeGreaterThanOrEqual(0.119);
    const plano = openingPlanPaths(m, { detail: 'mid', angle: Math.PI / 2, planDisplay: 'symbolic', showSwing: true, swingStyle: 'arc', cutZ: 1 });
    expect(plano.some((q) => q.role === 'swing' || (q.role === 'leaf' && q.closed))).toBe(true);
    const linhas = openingLinePaths(m, 1, openingLineConvention(s.project), 'elevation');
    expect(linhas.length).toBeGreaterThan(0);
    // Corte/elevação: a cortina entra com o painel e a esquadria virtual (modelo + símbolo).
    const sec = computeSection(s.project, { a: { x: 0, y: -5 }, b: { x: 4, y: -5 }, depth: 20 }, ['lv_0']);
    expect(sec.beyond.some((b) => b.wallId === 'ct1' && b.materialId === 'mat_vidro')).toBe(true);
    const ab = sec.openings.find((o) => o.openingId.startsWith('cortina-esq|'));
    expect(ab).toBeTruthy();
    expect(ab!.model.parts.some((x) => x.role === 'handle')).toBe(true);
    expect(openingLinePaths(ab!.model, ab!.viewSide, ab!.openingLine, 'elevation').length).toBeGreaterThan(0);
  });

  it('porta de correr grande mantém 1,80 m em dois módulos e desenha as folhas com puxador', () => {
    const s = cena({ u: { mode: 'fixedNumber', count: 4 }, L: 4, v: { mode: 'manual', positions: [2.4], anchor: 'start' } });
    colocar(s, 'ot_cortina_pcorrer_vidro_180x210', { i: 1, j: 0, align: 'start' });
    const v = vao(s.project);
    expect(v.largura).toBeCloseTo(1.8, 3);
    expect(v.altura).toBeCloseTo(2.1, 3);
    const m = modeloDaEsquadriaCortina(s.project, v.esq);
    expect(m.openings.filter((o) => o.kind === 'slide').length).toBeGreaterThanOrEqual(2);
    expect(m.parts.some((x) => x.role === 'handle' && x.id.includes('pull-bar'))).toBe(true);
    const plano = openingPlanPaths(m, { detail: 'mid', angle: Math.PI / 2, planDisplay: 'symbolic', showSwing: true, swingStyle: 'arc', cutZ: 1 });
    expect(plano.some((q) => q.role === 'arrow' || (q.role === 'leaf' && q.closed))).toBe(true);
  });

  it('porta pivotante grande mantém 1,20 m em dois módulos e tem arco/símbolo de abertura', () => {
    const s = cena({ u: { mode: 'fixedNumber', count: 4 }, L: 4, v: { mode: 'manual', positions: [3], anchor: 'start' } });
    colocar(s, 'ot_cortina_ppiv_vidro_120x270', { i: 1, j: 0, align: 'start' });
    const v = vao(s.project);
    expect(v.largura).toBeCloseTo(1.2, 3);
    expect(v.altura).toBeCloseTo(2.7, 3);
    const m = modeloDaEsquadriaCortina(s.project, v.esq);
    expect(m.openings.some((o) => o.kind === 'pivot')).toBe(true);
    expect(m.parts.some((x) => x.role === 'handle' && x.id.includes('pull-bar'))).toBe(true);
    const plano = openingPlanPaths(m, { detail: 'mid', angle: Math.PI / 2, planDisplay: 'symbolic', showSwing: true, swingStyle: 'arc', cutZ: 1 });
    expect(plano.some((q) => q.role === 'swing')).toBe(true);
    expect(openingLinePaths(m, 1, openingLineConvention(s.project), 'elevation').length).toBeGreaterThan(0);
  });
});

describe('perfis configuráveis e vidro estrutural no adaptador do kernel', () => {
  it('manda largura e material diferentes por classe e achata os perfis internos no vidro estrutural', () => {
    const perfis = {
      mullionBorder: { width: 0.08, materialId: 'mat_madeira' },
      mullionInterior: { width: 0.04, materialId: 'mat_vidro' },
      transomBorder: { width: 0.1, materialId: 'mat_aluminio' },
      transomInterior: { width: 0.03, materialId: 'mat_madeira' },
    };
    const s = cena({ spec: { profiles: perfis } });
    const e = entradaCortinaDoProjeto(s.project);
    const larguras = e.entrada.montantes.map((m) => Math.round(m.width * 1000) / 1000).sort((a, b) => a - b);
    expect(larguras).toEqual([0.03, 0.04, 0.08, 0.1]);
    expect(e.entrada.montantes.some((m) => m.materialId === 'mat_madeira')).toBe(true);
    // Mudar para vidro estrutural muda a assinatura e os perfis internos ficam finos (12 mm).
    s.exec({ type: 'upsertWallType', wallType: { ...s.project.wallTypes.wt_ct!, curtain: { ...(s.project.wallTypes.wt_ct!.curtain!), structuralGlazing: true } } });
    const e2 = entradaCortinaDoProjeto(s.project);
    expect(e2.assinatura).not.toBe(e.assinatura);
    const internos = e2.entrada.montantes.filter((m) => Math.abs(m.width - 0.012) < 1e-9);
    expect(internos.length).toBe(2);
    expect(e2.entrada.montantes.some((m) => Math.abs(m.width - 0.08) < 1e-9)).toBe(true);
    expect(e2.entrada.montantes.some((m) => Math.abs(m.width - 0.1) < 1e-9)).toBe(true);
  });
});

describe('módulo regular automático e travessa principal no kernel', () => {
  it('distribui os montantes por igual na largura e alinha a travessa principal à altura/nível escolhido', () => {
    const s = cena({ L: 7.8, H: 6, spec: { regularModule: 1.3, v: { mode: 'fixedNumber', count: 1 }, mainTransomHeight: 3 } });
    const res = resolverParede(s.project, s.project.elements.ct1 as never)!;
    expect(res.u).toHaveLength(5);
    [1.3, 2.6, 3.9, 5.2, 6.5].forEach((x, i) => expect(res.u[i]!.pos).toBeCloseTo(x, 9));
    const g = servicoCortina().grade(s.project, 'lv_0')?.get('ct1');
    const us = (g?.linhas ?? []).filter((l) => l.eixo === 'u').map((l) => l.pos).sort((a, b) => a - b);
    expect(us).toHaveLength(5);
    [1.3, 2.6, 3.9, 5.2, 6.5].forEach((x, i) => expect(us[i]!).toBeCloseTo(x, 3));
    const vs = (g?.linhas ?? []).filter((l) => l.eixo === 'v').map((l) => l.pos);
    expect(vs.some((x) => Math.abs(x - 3) < 1e-3)).toBe(true);
  });

  it('travessa principal alinhada a um nível do projeto entra no kernel', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_n2', name: 'Nível 2', elevation: 3 }) });
    const spec: CurtainSpec = especCortinaTeste({ v: { mode: 'fixedNumber', count: 1 }, mainTransomLevelId: 'lv_n2', u: { mode: 'fixedNumber', count: 6 } });
    const wt: WallType = tipoCortinaTeste(spec);
    s.exec({ type: 'upsertWallType', wallType: wt });
    s.exec({ type: 'addWall', wall: makeWall({ id: 'ct1', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 7.8, y: 0 }, height: 6 }) });
    const g = servicoCortina().grade(s.project, 'lv_0')?.get('ct1');
    const vs = (g?.linhas ?? []).filter((l) => l.eixo === 'v').map((l) => l.pos);
    expect(vs.some((x) => Math.abs(x - 3) < 1e-3)).toBe(true);
  });
});
