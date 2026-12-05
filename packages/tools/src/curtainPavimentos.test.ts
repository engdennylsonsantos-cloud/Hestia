// Porta e janela na parede cortina em PAVIMENTOS ACIMA do térreo (níveis 0 / 3 / 6 m), pelo caminho real da ferramenta (clique na planta do nível e na 3D) com o
// kernel wasm (CPU). Confere a base da esquadria (z relativo à base da cortina), o vão do tipo, a estrutura (sem furo nem sobreposição) e a recusa/aviso.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import {
  ProjectStore,
  createEmptyProject,
  makeLevel,
  makeRoof,
  makeSlab,
  makeWall,
  type Id,
  type Project,
  type Wall,
} from '@hestia/model';
import {
  definirGerenciadorDaCortina,
  esquadriasDaCortina,
  instalarDespachoKernel,
  removerDespachoKernel,
  servicoCortina,
  subelementosDaCortina,
  zDaCortina,
} from '@hestia/engine';
import { cobertura, mapaDaCobertura, topoDaElevacao, triangulosDaMalha } from '../../engine/src/cortinaTopoMedida.ts';
import { especCortinaTeste, tipoCortinaTeste } from '../../engine/src/fixtureCortina.ts';
import { createTool, type PointerInfo, type ToolEnv, type ToolOptions } from './index.ts';

beforeAll(async () => {
  const ger = await GerenciadorKernelV2.dosBytes(readFileSync(new URL('../../geom/assets/geom_wasm.wasm', import.meta.url)));
  instalarDespachoKernel({ gerenciador: () => ger, config: () => ({ fatiaA: true, fatiaB: true, sombra: false }) });
  definirGerenciadorDaCortina(() => ger);
});
afterAll(() => {
  definirGerenciadorDaCortina(() => null);
  removerDespachoKernel();
});

const L = 6;
const rect = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** Onde a cortina fica: nível, altura e como o topo é anexado. */
interface Caso {
  nome: string;
  nivel: Id;
  /** Nível da vista ativa na planta onde o usuário clica. */
  vista: Id;
  altura: number;
  baseOffset?: number;
  telhado?: boolean;
  topoLaje?: boolean;
}

const CASOS: Caso[] = [
  { nome: 'térreo (controle)', nivel: 'lv_0', vista: 'lv_0', altura: 3 },
  { nome: '2º pavimento (3 m)', nivel: 'lv_1', vista: 'lv_1', altura: 3 },
  { nome: '3º pavimento (6 m)', nivel: 'lv_2', vista: 'lv_2', altura: 3 },
  { nome: '3º pavimento com topo anexado ao telhado', nivel: 'lv_2', vista: 'lv_2', altura: 3, telhado: true },
  { nome: '2º pavimento com topo anexado à laje de cima', nivel: 'lv_1', vista: 'lv_1', altura: 3, topoLaje: true },
  { nome: '2º pavimento com base elevada 0,5 m', nivel: 'lv_1', vista: 'lv_1', altura: 2.5, baseOffset: 0.5 },
  { nome: 'do térreo ao 3º pavimento (9 m), clique na vista do 3º', nivel: 'lv_0', vista: 'lv_2', altura: 9 },
  { nome: 'do térreo ao 3º pavimento (9 m), clique na vista do térreo', nivel: 'lv_0', vista: 'lv_0', altura: 9 },
  { nome: 'do térreo ao 3º pavimento (9 m), clique na vista do 2º', nivel: 'lv_0', vista: 'lv_1', altura: 9 },
];

function montar(c: Caso, grade: { u?: number } = {}): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_2', name: 'Pav 3', elevation: 6 }) });
  s.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_3', name: 'Cobertura', elevation: 9 }) });
  s.exec({
    type: 'upsertWallType',
    wallType: tipoCortinaTeste(especCortinaTeste({ u: { mode: 'fixedNumber', count: grade.u ?? 4 }, v: { mode: 'manual', positions: Array.from({ length: Math.ceil(c.altura / 1.5) - 1 }, (_, k) => 1.5 * (k + 1)), anchor: 'start' } })),
  });
  let anexo: Partial<Wall> = {};
  if (c.telhado) {
    s.exec({ type: 'addRoof', roof: makeRoof({ id: 'r1', typeId: 'rt_ceramica', levelId: c.nivel, boundary: rect(-1, -1, 7, 1), shape: 'shed', slopePercent: 30, dir: { x: 1, y: 0 }, heightOffset: 2.3 }) });
    anexo = { attachTopToRoof: true };
  }
  if (c.topoLaje) {
    const acima = c.nivel === 'lv_1' ? 'lv_2' : 'lv_1';
    s.exec({ type: 'addSlab', slab: makeSlab({ id: 'lj1', typeId: 'ls_mac12', levelId: acima, boundary: rect(-1, -1, 7, 1) }) });
    anexo = { attachTopToFloor: true, topLevelId: acima };
  }
  s.exec({ type: 'addWall', wall: makeWall({ id: 'ct1', typeId: 'wt_ct', levelId: c.nivel, a: { x: 0, y: 0 }, b: { x: L, y: 0 }, height: c.altura, baseOffset: c.baseOffset ?? 0, ...anexo }) });
  return s;
}

function ambiente(s: ProjectStore, vista: Id, o: Partial<ToolOptions> = {}) {
  const dizer: string[] = [];
  const env: ToolEnv = {
    project: () => s.project,
    levelId: () => vista,
    selection: () => [],
    setSelection: () => {},
    exec: (c) => s.exec(c),
    transaction: (l, fn) => s.transaction(l, fn),
    metersPerPixel: () => 0.01,
    gridStep: () => 0.1,
    say: (m) => dizer.push(m),
    done: () => {},
    options: () => ({ doorTypeId: 'ot_pgiro90', windowTypeId: 'ot_jm_80x60', curtainFit: 'grid', ...o }) as ToolOptions,
    setOptions: () => {},
    subelementos: (id) => subelementosDaCortina(s.project, id),
    subelemento: () => null,
    setSubelemento: () => {},
    trocarFerramenta: () => {},
    confirm: () => true,
  };
  return { env, dizer };
}
/** A confirmação de fundir é uma promessa: deixa a fila andar. */
const descarga = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const P = (x: number, y: number, extra: Partial<PointerInfo> = {}): PointerInfo => ({ raw: { x, y }, shift: false, ctrl: false, alt: false, ...extra });

/** Medidas (z relativo à base da cortina): vãos e cobertura da elevação. */
function medir(p: Project) {
  const w = p.elements.ct1 as Wall;
  const z = zDaCortina(p, w)!;
  const portas = esquadriasDaCortina(p).map((e) => e.porta);
  const tris = triangulosDaMalha(servicoCortina().malha(p)!, 'ct1');
  // A malha vem em cota absoluta: leva à base da cortina.
  for (const l of tris.values()) for (const t of l) for (const k of [1, 3, 5]) t[k] = t[k]! - z.z0;
  const topo = (s: number): number => topoDaElevacao(z.profile, z.height, s);
  const cob = cobertura(tris, L, z.height, topo, portas.map((q) => [q.s0, q.s1, q.z0, q.z1] as [number, number, number, number]));
  if (process.env.TOPO_MAPA) console.log(`${expect.getState().currentTestName}\n${mapaDaCobertura(tris, L, z.height, topo, portas.map((q) => [q.s0, q.s1, q.z0, q.z1] as [number, number, number, number]), Number(process.env.TOPO_MAPA))}`);
  return { z, portas, cob, avisos: (servicoCortina().avisos(p) ?? []).map((a) => a.codigo) };
}

/** Furo de poucos cm2 (faixa de 1 pixel no encontro de montantes) é ruído do raster; mais que isso é defeito. */
const RUIDO = 40;

for (const modo of ['grid', 'cell'] as const) {
  describe(`esquadria na cortina por pavimento, modo ${modo === 'grid' ? 'ajustar grade' : 'preencher célula'}`, () => {
    for (const c of CASOS) {
      it(`${c.nome}: porta pela planta`, async () => {
        const s = montar(c);
        const { env, dizer } = ambiente(s, c.vista, { curtainFit: modo });
        const t = createTool('curtainDoor', env);
        t.start();
        t.click(P(1.5, 0.02));
        await descarga();
        const cel = ((s.project.elements.ct1 as Wall).curtain?.cells ?? []).filter((x) => x.override.kind === 'opening');
        expect(cel, `mensagens: ${dizer.join(' | ')}`).toHaveLength(1);
        const m = medir(s.project);
        expect(m.portas).toHaveLength(1);
        const q = m.portas[0]!;
        expect(q.s1 - q.s0).toBeCloseTo(0.98, 3);
        expect(q.z1 - q.z0).toBeCloseTo(2.15, 3);
        expect(q.z0, 'base da porta = base da cortina').toBeCloseTo(0, 3);
        expect(m.cob.furos, 'furos ' + JSON.stringify(m.cob.exemplosFuros)).toBeLessThanOrEqual(RUIDO);
        expect(m.cob.sobrepostos, 'sobrepostos').toBeLessThanOrEqual(RUIDO);
        expect(m.cob.forasDoContorno).toBe(0);
      });

      it(`${c.nome}: janela pela planta (fileira do corte)`, async () => {
        const s = montar(c);
        const { env, dizer } = ambiente(s, c.vista, { curtainFit: modo });
        const t = createTool('curtainWindow', env);
        t.start();
        t.click(P(4.5, 0.02));
        await descarga();
        const cel = ((s.project.elements.ct1 as Wall).curtain?.cells ?? []).filter((x) => x.override.kind === 'opening');
        expect(cel, `mensagens: ${dizer.join(' | ')}`).toHaveLength(1);
        const m = medir(s.project);
        expect(m.portas).toHaveLength(1);
        const q = m.portas[0]!;
        expect(q.s1 - q.s0).toBeCloseTo(0.8, 3);
        expect(q.z1 - q.z0).toBeCloseTo(0.6, 3);
        // O peitoril conta da base da fileira clicada (a janela de 1,5 m de peitoril sobe a partir dela): sempre em cima de uma linha da grade de 1,5 m.
        expect(((q.z0 - 1.5) / 1.5) % 1 === 0 || Math.abs(((q.z0 - 1.5) / 1.5) % 1) < 1e-3, `peitoril ${q.z0}`).toBe(true);
        expect(m.cob.furos, 'furos ' + JSON.stringify(m.cob.exemplosFuros)).toBeLessThanOrEqual(RUIDO);
        expect(m.cob.sobrepostos, 'sobrepostos').toBeLessThanOrEqual(RUIDO);
      });

      it(`${c.nome}: porta e janela pela 3D (altura absoluta da superfície)`, async () => {
        const s = montar(c);
        const z0 = zDaCortina(s.project, s.project.elements.ct1 as Wall)!.z0;
        const { env, dizer } = ambiente(s, c.vista, { curtainFit: modo });
        const porta = createTool('curtainDoor', env);
        porta.start();
        porta.click(P(1.5, 0, { hit3d: 'ct1', hitZ: z0 + 0.8 }));
        await descarga();
        const janela = createTool('curtainWindow', env);
        janela.start();
        janela.click(P(4.5, 0, { hit3d: 'ct1', hitZ: z0 + 0.7 }));
        await descarga();
        const cel = ((s.project.elements.ct1 as Wall).curtain?.cells ?? []).filter((x) => x.override.kind === 'opening');
        expect(cel, `mensagens: ${dizer.join(' | ')}`).toHaveLength(2);
        const m = medir(s.project);
        expect(m.portas).toHaveLength(2);
        const [a, b] = [...m.portas].sort((x, y) => x.s0 - y.s0);
        expect(a!.z0).toBeCloseTo(0, 3);
        expect(a!.z1 - a!.z0).toBeCloseTo(2.15, 3);
        expect(b!.z0, 'peitoril da janela (fileira de base)').toBeCloseTo(1.5, 3);
        expect(m.cob.furos, 'furos ' + JSON.stringify(m.cob.exemplosFuros)).toBeLessThanOrEqual(RUIDO);
        expect(m.cob.sobrepostos, 'sobrepostos').toBeLessThanOrEqual(RUIDO);
      });
    }
  });
}

describe('controle: a cortina sem esquadria, em cada pavimento, não tem furo nem sobreposição', () => {
  for (const c of CASOS) {
    it(c.nome, () => {
      const m = medir(montar(c).project);
      expect(m.cob.furos, 'furos ' + JSON.stringify(m.cob.exemplosFuros)).toBeLessThanOrEqual(RUIDO);
      expect(m.cob.sobrepostos, 'sobrepostos').toBeLessThanOrEqual(RUIDO);
      expect(m.cob.forasDoContorno).toBe(0);
    });
  }
});
