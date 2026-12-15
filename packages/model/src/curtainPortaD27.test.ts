import { describe, expect, it } from 'vitest';
import {
  createEmptyProject,
  makeWall,
  ProjectStore,
  resolverParede,
  type Command,
  type CurtainInstance,
  type CurtainSpec,
  type OpeningType,
  type Project,
  type Wall,
  type WallType,
} from './index.ts';

// D27 (porta na parede cortina): tamanho do tipo no ajuste de grade, linhas restritas à célula, projeto antigo
// com `wholeModule` preservado e sobra pequena absorvida sem linha estreita. Valores literais conferidos à mão.

const base = (): WallType => createEmptyProject().wallTypes.wt_alv14!;

const grade = (over: Partial<CurtainSpec> = {}): CurtainSpec => ({
  depth: 0.1,
  u: { mode: 'fixedNumber', count: 6 },
  v: { mode: 'manual', positions: [2.4], anchor: 'start' },
  mullions: {
    interiorVertical: 'mul_ret_50x100',
    interiorHorizontal: 'mul_ret_50x100',
    borderStart: 'mul_ret_50x100',
    borderEnd: 'mul_ret_50x100',
    borderBottom: 'mul_ret_50x100',
    borderTop: 'mul_ret_50x100',
    corner: null,
    joinPriority: 'vertical',
  },
  defaultPanelTypeId: 'pnl_vidro_10',
  ...over,
});

const novoProjeto = (): Project => {
  const p = createEmptyProject();
  for (const id of Object.keys(p.wallTypes)) if (p.wallTypes[id]!.family === 'curtain') delete p.wallTypes[id];
  return p;
};

function cenario(over: Partial<CurtainSpec> = {}, L = 7.8, H = 3): ProjectStore {
  const s = new ProjectStore(novoProjeto());
  const tipo: WallType = { ...base(), id: 'wt_ct', name: 'Cortina teste', family: 'curtain', curtain: grade(over), layers: [], strips: [], wrapInserts: 'none', wrapEnds: 'none' };
  s.exec({ type: 'upsertWallType', wallType: tipo });
  s.exec({ type: 'addWall', wall: { ...makeWall({ id: 'w_ct', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: L, y: 0 }, height: H }), curtain: {} } });
  return s;
}

const paredeDe = (s: ProjectStore): Wall => s.project.elements.w_ct as Wall;
const instDe = (s: ProjectStore): CurtainInstance => paredeDe(s).curtain ?? {};
const aberturas = (s: ProjectStore) => (instDe(s).cells ?? []).filter((e) => e.override.kind === 'opening');

const colocar = (over: Partial<Extract<Command, { type: 'setCellOpening' }>> = {}): Command => ({
  type: 'setCellOpening',
  wallId: 'w_ct',
  i: 2,
  j: 0,
  openingTypeId: 'ot_pgiro90',
  flipHand: false,
  flipFacing: false,
  mark: '',
  fit: 'grid',
  align: 'center',
  fundir: true,
  ...over,
});

describe('D27: linhas da porta não passam da célula em 6 módulos x 2 fileiras', () => {
  it('a porta de 0,98 x 2,15 fica na célula (2, 0) e só tem trechos visíveis dentro dela; apagar devolve a grade', () => {
    const s = cenario();
    const resAntes = resolverParede(s.project, paredeDe(s))!;
    const gradeAntes = { u: resAntes.bu, v: resAntes.bv, canon: resAntes.canon };
    // Célula (2, 0): coluna 2,6..3,9 m e fileira 0..2,4 m.
    s.exec(colocar({ i: 2, j: 0 }));
    const inst = instDe(s);
    const linhas = inst.addedLines ?? [];
    expect(linhas.length).toBeGreaterThan(0);
    expect(linhas.some((l) => l.axis === 'v' && Math.abs(l.pos - 2.175) < 1e-9)).toBe(true);
    // Porta 0,98 na célula de 1,30: sobra de 0,131 por lado (< 0,15) encosta à esquerda; linha só à direita (2,6 + 1,038 = 3,638).
    expect(linhas.filter((l) => l.axis === 'u').map((l) => l.pos).sort((a, b) => a - b)).toEqual([3.638]);
    const res = resolverParede(s.project, paredeDe(s))!;
    const removidos = res.segmentos;
    const foraDaCelula = (sg: { line: { added?: string }; k: number }): boolean => {
      const linha = linhas.find((l) => l.id === sg.line.added)!;
      if (linha.axis === 'u') {
        const z0 = res.bv[sg.k]!;
        const z1 = res.bv[sg.k + 1]!;
        return z0 < -1e-6 || z1 > 2.4 + 1e-6;
      }
      const x0 = res.bu[sg.k]!;
      const x1 = res.bu[sg.k + 1]!;
      return x0 < 2.6 - 1e-6 || x1 > 3.9 + 1e-6;
    };
    // Todo segmento VISÍVEL das linhas novas está dentro da célula: nenhuma linha nova atravessa a fachada.
    for (const l of linhas) {
      const nk = l.axis === 'u' ? res.nv : res.nu;
      for (let k = 0; k < nk; k++) {
        if (removidos.some((sg) => 'added' in sg.line && sg.line.added === l.id && sg.k === k)) continue;
        const sg = { line: { added: l.id }, k };
        expect(foraDaCelula(sg), `${l.id} visível em k=${k}`).toBe(false);
      }
    }
    // O override fica na célula da grade original; sem `wholeModule` nas inserções novas.
    expect(aberturas(s)[0]!.key).toMatchObject({ i: 2, j: 0 });
    expect(aberturas(s)[0]!.override).not.toHaveProperty('wholeModule');
    // Trocar o tipo refaz o ajuste na mesma célula, ainda sem linha fora dela.
    s.exec({ type: 'updateCellOpening', wallId: 'w_ct', i: 2, j: 0, patch: { openingTypeId: 'ot_pgiro80', fundir: true } });
    const res2 = resolverParede(s.project, paredeDe(s))!;
    for (const l of instDe(s).addedLines ?? []) {
      const nk = l.axis === 'u' ? res2.nv : res2.nu;
      for (let k = 0; k < nk; k++) {
        if (res2.segmentos.some((sg) => 'added' in sg.line && sg.line.added === l.id && sg.k === k)) continue;
        const dentro =
          l.axis === 'u'
            ? (res2.bv[k] ?? 0) >= -1e-6 && (res2.bv[k + 1] ?? 0) <= 2.4 + 1e-6
            : (res2.bu[k] ?? 0) >= 2.6 - 1e-6 && (res2.bu[k + 1] ?? 0) <= 3.9 + 1e-6;
        expect(dentro, `${l.id} visível fora da célula`).toBe(true);
      }
    }
    // Apagar a porta devolve a grade original inteira.
    const cel = aberturas(s)[0]!.key;
    s.exec({ type: 'removeCellOpening', wallId: 'w_ct', i: cel.i, j: cel.j });
    expect(aberturas(s)).toHaveLength(0);
    expect(instDe(s).addedLines ?? []).toEqual([]);
    expect(instDe(s).removedSegments ?? []).toEqual([]);
    const resFim = resolverParede(s.project, paredeDe(s))!;
    expect({ u: resFim.bu, v: resFim.bv, canon: resFim.canon }).toEqual(gradeAntes);
  });
});

describe('D27: projeto antigo com wholeModule abre igual', () => {
  it('preserva a porta de módulo inteiro, a bandeira e a regra salva ao abrir e ao inverter/marcar', () => {
    const s = cenario();
    const id = 'ct_op_1_0';
    const segs = [0, 2, 3, 4, 5].map((k) => ({ line: { added: id }, k, nk: 6, mid: (k + 0.5) / 6 }));
    const bruto = structuredClone(s.project);
    const parede = bruto.elements.w_ct as Wall;
    parede.curtain = {
      addedLines: [{ id, axis: 'v', pos: 2.125, boundTo: { i: 1, j: 0, s: 0.25, z: 2.125 / 6, nu: 6, nv: 3 } }],
      removedSegments: segs,
      cells: [
        {
          key: { i: 1, j: 0, s: 0.25, z: 2.125 / 6, nu: 6, nv: 3 },
          override: {
            kind: 'opening',
            openingTypeId: 'ot_pgiro90',
            flipHand: false,
            flipFacing: false,
            fit: 'grid',
            wholeModule: true,
            mark: 'P1',
            linkedLines: [id],
            linkedSegments: segs,
          },
        },
      ],
    };
    const antigo = new ProjectStore(bruto);
    const res = resolverParede(antigo.project, paredeDe(antigo))!;
    expect(res.v.map((l) => l.pos)).toEqual([2.125, 2.4]);
    expect(res.u.map((l) => l.pos)).toEqual([1.3, 2.6, 3.9, 5.2, 6.5]);
    expect(aberturas(antigo)[0]!.key).toMatchObject({ i: 1, j: 0 });
    expect(aberturas(antigo)[0]!.override).toMatchObject({ wholeModule: true, fit: 'grid', mark: 'P1' });
    // Inverter lado e marcar não converte o projeto antigo para a regra nominal.
    antigo.exec({ type: 'updateCellOpening', wallId: 'w_ct', i: 1, j: 0, patch: { flipHand: true, mark: 'P2' } });
    expect(aberturas(antigo)[0]!.override).toMatchObject({ wholeModule: true, flipHand: true, mark: 'P2' });
    expect((instDe(antigo).addedLines ?? []).map((l) => l.pos)).toEqual([2.125]);
  });
});

describe('D27: sobra pequena vira uma faixa só e não cria linha de vidro estreito', () => {
  it('porta de 1,05 m numa célula de 1,30 m encosta no lado esquerdo e deixa a sobra à direita, com uma linha só', () => {
    const s = cenario();
    const t: OpeningType = { ...createEmptyProject().openingTypes.ot_pgiro90!, id: 'ot_p105', width: 1.05, height: 2.1, nominalRef: 'opening' };
    s.exec({ type: 'upsertOpeningType', openingType: t });
    s.exec(colocar({ i: 2, j: 0, openingTypeId: 'ot_p105' }));
    const inst = instDe(s);
    // Gasta 1,05 + 0,05 (montantes) + 0,008 (folgas) = 1,108; sobra de 0,096 por lado no centro (< 0,15):
    // passa a alinhar ao início e a sobra junta-se à direita (0,192 m, uma única linha em 3,708 m).
    expect((inst.addedLines ?? []).filter((l) => l.axis === 'u').map((l) => l.pos)).toEqual([3.708]);
    expect(aberturas(s)[0]!.override).toMatchObject({ fit: 'grid', align: 'center' });
    const res = resolverParede(s.project, paredeDe(s))!;
    expect(res.u.filter((l) => l.added !== undefined).map((l) => l.pos)).toEqual([3.708]);
  });

  it('porta de 1,10 m numa célula de 1,30 m: sobra menor que a célula mínima não cria linha vertical', () => {
    const s = cenario();
    const t: OpeningType = { ...createEmptyProject().openingTypes.ot_pgiro90!, id: 'ot_p110', width: 1.1, height: 2.1, nominalRef: 'opening' };
    s.exec({ type: 'upsertOpeningType', openingType: t });
    s.exec(colocar({ i: 2, j: 0, openingTypeId: 'ot_p110' }));
    const inst = instDe(s);
    expect((inst.addedLines ?? []).filter((l) => l.axis === 'u')).toEqual([]);
    expect((inst.addedLines ?? []).filter((l) => l.axis === 'v').map((l) => l.pos)).toEqual([2.125]);
  });
});
