// D27: medida real no kernel wasm (CPU) para a porta da cortina com o tamanho do tipo, sobra pequena e projeto antigo
// salvo com `wholeModule: true` (continua ocupando o módulo inteiro).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GerenciadorKernelV2 } from '@hestia/geom';
import { createEmptyProject, makeWall, ProjectStore, type Command, type OpeningType, type Project, type Wall } from '@hestia/model';
import { instalarDespachoKernel, removerDespachoKernel } from './kernelDespacho.ts';
import { definirGerenciadorDaCortina, servicoCortina } from './kernelCortinaServico.ts';
import { esquadriasDaCortina } from './cortinaEsquadrias.ts';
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

function cena(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  const spec = especCortinaTeste({ u: { mode: 'fixedNumber', count: 6 }, v: { mode: 'manual', positions: [2.4], anchor: 'start' } });
  s.exec({ type: 'upsertWallType', wallType: tipoCortinaTeste(spec) });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'ct1', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 7.8, y: 0 }, height: 3 }) });
  return s;
}

const colocar = (over: Partial<Extract<Command, { type: 'setCellOpening' }>> = {}): Command => ({
  type: 'setCellOpening',
  wallId: 'ct1',
  i: 2,
  j: 0,
  openingTypeId: 'ot_pgiro90',
  flipHand: false,
  flipFacing: false,
  mark: 'T',
  fit: 'grid',
  align: 'center',
  fundir: true,
  ...over,
});

function trechosVisiveis(p: Project, eixo: 'u' | 'v', pos: number): Array<{ de: number; ate: number }> {
  const g = servicoCortina().grade(p, 'lv_0')?.get('ct1');
  expect(g, 'grade do kernel').toBeTruthy();
  const nu = g!.linhas.filter((l) => l.eixo === 'u').length + 1;
  const linha = g!.linhas.find((l) => l.eixo === eixo && Math.abs(l.pos - pos) < TOL);
  expect(linha, `linha ${eixo} em ${pos}`).toBeTruthy();
  const global = eixo === 'u' ? linha!.indice : nu + 1 + linha!.indice;
  return g!.segmentos.filter((sg) => sg.linha === global && !sg.removido).map((sg) => ({ de: sg.de, ate: sg.ate }));
}

describe('D27: projeto antigo com wholeModule abre igual no kernel', () => {
  it('preserva o módulo inteiro de 1,242 x 2,1 m e a bandeira visível só na coluna da porta', () => {
    const s = cena();
    const t: OpeningType = { ...(s.project.openingTypes.ot_pgiro90 as OpeningType), id: 'ot_p09', width: 0.9, height: 2.1, nominalRef: 'opening' };
    s.exec({ type: 'upsertOpeningType', openingType: t });
    const raw = structuredClone(s.project);
    const w = raw.elements.ct1 as Wall;
    const id = 'ct_op_1_0';
    const segs = [0, 2, 3, 4, 5].map((k) => ({ line: { added: id }, k, nk: 6, mid: (k + 0.5) / 6 }));
    w.curtain = {
      addedLines: [{ id, axis: 'v', pos: 2.125, boundTo: { i: 1, j: 0, s: 0.25, z: 2.125 / 6, nu: 6, nv: 3 } }],
      removedSegments: segs,
      cells: [
        {
          key: { i: 1, j: 0, s: 0.25, z: 2.125 / 6, nu: 6, nv: 3 },
          override: { kind: 'opening', openingTypeId: 'ot_p09', flipHand: false, flipFacing: false, fit: 'grid', wholeModule: true, mark: 'P1', linkedLines: [id], linkedSegments: segs },
        },
      ],
    };
    const antigo = new ProjectStore(raw);
    const e = esquadriasDaCortina(antigo.project);
    expect(e).toHaveLength(1);
    const q = e[0]!.porta;
    // Módulo inteiro da coluna 1 (1,3 a 2,6 m): faces livres 1,325..2,575, folga 4 mm de cada lado; altura 2,1 m (bandeira acima).
    expect(q.s0).toBeCloseTo(1.329, 3);
    expect(q.s1).toBeCloseTo(2.571, 3);
    expect(q.s1 - q.s0).toBeCloseTo(1.242, 3);
    expect(q.z0).toBeCloseTo(0, 6);
    expect(q.z1 - q.z0).toBeCloseTo(2.1, 3);
    const bandeira = trechosVisiveis(antigo.project, 'v', 2.125);
    expect(bandeira).toHaveLength(1);
    expect(bandeira[0]!.de).toBeCloseTo(1.3, 3);
    expect(bandeira[0]!.ate).toBeCloseTo(2.6, 3);
  });
});

describe('D27: sobra pequena no kernel', () => {
  it('porta de 1,10 x 2,10 encosta à esquerda da célula de 1,30 m e mede 1,10 m, sem linha vertical de vidro estreito', () => {
    const s = cena();
    const t: OpeningType = { ...(s.project.openingTypes.ot_pgiro90 as OpeningType), id: 'ot_p110', width: 1.1, height: 2.1, nominalRef: 'opening' };
    s.exec({ type: 'upsertOpeningType', openingType: t });
    s.exec(colocar({ openingTypeId: 'ot_p110' }));
    const e = esquadriasDaCortina(s.project);
    expect(e).toHaveLength(1);
    const q = e[0]!.porta;
    // Célula (2, 0): faces livres 2,625..3,875; o alinhamento central cai para o início (sobra 0,142 < 0,15).
    expect(q.s0).toBeCloseTo(2.629, 3);
    expect(q.s1).toBeCloseTo(3.729, 3);
    expect(q.s1 - q.s0).toBeCloseTo(1.1, 3);
    expect(q.z0).toBeCloseTo(0, 6);
    expect(q.z1 - q.z0).toBeCloseTo(2.1, 3);
    const g = servicoCortina().grade(s.project, 'lv_0')?.get('ct1');
    expect(g!.linhas.filter((l) => l.eixo === 'u' && l.origem === 1).map((l) => l.pos)).toEqual([]);
  });
});
