import { describe, expect, it } from 'vitest';
import {
  createEmptyProject,
  curtainTypeIssue,
  makeLevel,
  makeWall,
  moduloRegular,
  mullionEfetivo,
  ProjectStore,
  resolverParede,
  validateProject,
  type Command,
  type CurtainSpec,
  type OpeningType,
  type Project,
  type Wall,
  type WallType,
} from './index.ts';

// Parede cortina (ficha d10-cortina): porta no tamanho do tipo com sobra e bandeira em vidro fixo, vizinhas, perfis
// configuráveis/vidro estrutural e módulo regular + travessa principal. Valores literais conferidos à mão.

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

const tipoDe = (id: string, baseId: string, over: Partial<OpeningType>): OpeningType => ({
  ...(createEmptyProject().openingTypes[baseId] as OpeningType),
  id,
  ...over,
});

const PORTA_09 = tipoDe('ot_porta09', 'ot_p80', { name: 'Porta 90', width: 0.9, height: 2.1, sill: 0, leaves: 1, plan: 'swing' });
const PORTA_18 = tipoDe('ot_porta18', 'ot_p160', { name: 'Porta dupla 180', width: 1.8, height: 2.1, sill: 0 });
const PORTA_08 = tipoDe('ot_porta08', 'ot_p80', { name: 'Porta 80', width: 0.8, height: 2.1, sill: 0, leaves: 1, plan: 'swing' });

function cenario(over: Partial<CurtainSpec> = {}, L = 7.8, H = 3): ProjectStore {
  const s = new ProjectStore(novoProjeto());
  const tipo: WallType = { ...base(), id: 'wt_ct', name: 'Cortina teste', family: 'curtain', curtain: grade(over), layers: [], strips: [], wrapInserts: 'none', wrapEnds: 'none' };
  s.exec({ type: 'upsertWallType', wallType: tipo });
  s.exec({ type: 'addWall', wall: { ...makeWall({ id: 'w_ct', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: L, y: 0 }, height: H }), curtain: {} } });
  for (const o of [PORTA_09, PORTA_18, PORTA_08]) s.exec({ type: 'upsertOpeningType', openingType: o });
  return s;
}

const paredeDe = (s: ProjectStore): Wall => s.project.elements.w_ct as Wall;
const instDe = (s: ProjectStore) => paredeDe(s).curtain ?? {};
const aberturas = (s: ProjectStore) => (instDe(s).cells ?? []).filter((e) => e.override.kind === 'opening');

const colocar = (over: Partial<Extract<Command, { type: 'setCellOpening' }>> = {}): Command => ({
  type: 'setCellOpening',
  wallId: 'w_ct',
  i: 1,
  j: 0,
  openingTypeId: 'ot_porta09',
  flipHand: false,
  flipFacing: false,
  mark: '',
  fit: 'grid',
  align: 'center',
  fundir: false,
  ...over,
});

describe('porta no ajuste de grade: tamanho do tipo, sobra e bandeira em vidro fixo só na célula', () => {
  it('porta de 0,90 m no módulo de 1,30 m: montantes da sobra e bandeira só dentro da célula', () => {
    const s = cenario();
    s.exec(colocar({ i: 1, j: 0 }));
    const inst = instDe(s);
    const linhas = inst.addedLines ?? [];
    expect(linhas).toHaveLength(3);
    // Centro em 1,95 m: 0,45 m de vão + 4 mm de folga + meio montante (25 mm) para cada lado.
    const verticais = linhas.filter((l) => l.axis === 'u').sort((a, b) => a.pos - b.pos);
    expect(verticais.map((l) => Math.round(l.pos * 1000) / 1000)).toEqual([1.471, 2.429]);
    const bandeira = linhas.find((l) => l.axis === 'v')!;
    expect(bandeira.pos).toBeCloseTo(2.125, 9);
    // A linha da bandeira está visível só na coluna da porta; fora dela, os trechos foram removidos.
    const id = bandeira.id;
    const removidosLinha = (inst.removedSegments ?? []).filter((sg) => 'added' in sg.line && sg.line.added === id);
    expect(removidosLinha.map((sg) => sg.k).sort((a, b) => a - b)).toEqual([0, 1, 3, 4, 5, 6, 7]);
    // Os montantes da sobra vão do piso à travessa principal (2,4 m): separam a porta e a bandeira dos vidros laterais.
    for (const l of verticais) expect((inst.removedSegments ?? []).filter((sg) => 'added' in sg.line && sg.line.added === l.id).map((sg) => sg.k).sort((a, b) => a - b)).toEqual([2]);
    const cel = aberturas(s)[0]!;
    expect(cel.override).toMatchObject({ kind: 'opening', fit: 'grid' });
    expect(cel.override).not.toHaveProperty('wholeModule');
    expect([...((cel.override as { linkedLines?: string[] }).linkedLines ?? [])].sort()).toEqual(linhas.map((l) => l.id).sort());
    expect(cel.key).toMatchObject({ i: 2, j: 0 });
    // Nada de linhas geradas tocadas: a grade existente continua com os mesmos montantes.
    expect((inst.removedSegments ?? []).every((sg) => 'added' in sg.line)).toBe(true);
    // A porta fica no vão inferior (0 a 2,125 m de linha, livre de 2,10 m); acima é a bandeira fixa (2,125 a 2,4 m).
    const res = resolverParede(s.project, paredeDe(s))!;
    expect(res.v.map((l) => l.pos)).toEqual([2.125, 2.4]);
    expect(res.bu.map((b) => Math.round(b * 1000) / 1000)).toEqual([0, 1.3, 1.471, 2.429, 2.6, 3.9, 5.2, 6.5, 7.8]);
  });

  it('porta dupla de 1,80 m funde dois módulos, encosta no início e a sobra vira vidro fixo', () => {
    const s = cenario();
    s.exec(colocar({ i: 2, j: 0, openingTypeId: 'ot_porta18', align: 'start' }));
    const inst = instDe(s);
    const linhas = inst.addedLines ?? [];
    expect(linhas).toHaveLength(2);
    // Começa em 2,6 + 0,025 + 0,004; o montante da sobra fica em 2,629 + 1,8 + 0,004 + 0,025.
    expect(linhas.find((l) => l.axis === 'u')!.pos).toBeCloseTo(4.458, 6);
    const bandeira = linhas.find((l) => l.axis === 'v')!;
    expect(bandeira.pos).toBeCloseTo(2.125, 9);
    const id = bandeira.id;
    const removidosLinha = (inst.removedSegments ?? []).filter((sg) => 'added' in sg.line && sg.line.added === id);
    expect(removidosLinha.map((sg) => sg.k).sort((a, b) => a - b)).toEqual([0, 1, 4, 5, 6]);
    // A divisória vertical entre as colunas 2 e 3 (linha gerada em 3,9 m) só some nas fileiras da porta/bandeira (k 0 e 1).
    const res = resolverParede(s.project, paredeDe(s))!;
    const divisoria = res.u.find((l) => Math.abs(l.pos - 3.9) < 1e-9)!;
    const removidosDivisoria = inst.removedSegments!.filter((sg) => !('added' in sg.line) && sg.line.axis === 'u' && sg.line.index === divisoria.indice).map((sg) => sg.k).sort((a, b) => a - b);
    expect(removidosDivisoria).toEqual([0, 1]);
    const cel = aberturas(s)[0]!;
    expect(cel.override).not.toHaveProperty('wholeModule');
    expect(cel.key).toMatchObject({ i: 2, j: 0 });
  });

  it('remover a porta devolve a grade original (um só passo de desfazer)', () => {
    const s = cenario();
    const antes = JSON.parse(JSON.stringify(instDe(s)));
    s.exec(colocar({ i: 1, j: 0, openingTypeId: 'ot_porta18' }));
    expect((instDe(s).addedLines ?? []).length).toBe(3);
    const cel = aberturas(s)[0]!.key;
    s.exec({ type: 'removeCellOpening', wallId: 'w_ct', i: cel.i, j: cel.j });
    expect(instDe(s).addedLines ?? []).toEqual([]);
    expect(instDe(s).removedSegments ?? []).toEqual([]);
    expect(instDe(s).cells ?? []).toEqual([]);
    const resAntes = resolverParede(s.project, paredeDe(s))!;
    expect(resAntes.u.map((l) => l.pos)).toEqual([1.3, 2.6, 3.9, 5.2, 6.5]);
    s.undo();
    expect(aberturas(s)).toHaveLength(1);
    s.undo();
    expect(JSON.parse(JSON.stringify(instDe(s)))).toEqual(antes);
  });

  it('porta mais alta que a primeira fileira ocupa a fileira de baixo até a bandeira, sem a regra de módulo inteiro', () => {
    const s = cenario({ u: { mode: 'fixedNumber', count: 4 }, v: { mode: 'fixedNumber', count: 2 } }, 4, 2.8);
    s.exec(colocar({ i: 1, j: 0, openingTypeId: 'ot_porta08' }));
    const cel = aberturas(s)[0]!;
    expect(cel.override).not.toHaveProperty('wholeModule');
    const res = resolverParede(s.project, paredeDe(s))!;
    expect(res.v.map((l) => l.pos)).toEqual([1.4, 2.125]);
    const removidos = instDe(s).removedSegments ?? [];
    // A linha intermediária 1,4 m só permanece fora das colunas da porta (a porta vai do piso à bandeira em 2,125 m).
    const linha14 = res.v.find((l) => Math.abs(l.pos - 1.4) < 1e-9)!;
    const rem14 = removidos.filter((sg) => !('added' in sg.line) && sg.line.axis === 'v' && sg.line.index === linha14.indice).map((sg) => sg.k);
    expect(rem14).toEqual([1]);
  });
});

describe('porta em célula vizinha de outra porta', () => {
  it('permite duas portas em células vizinhas, compartilha a travessa e apagar uma mantém a outra', () => {
    const s = cenario({ u: { mode: 'fixedNumber', count: 4 } }, 4, 3);
    s.exec(colocar({ i: 1, j: 0, openingTypeId: 'ot_porta08' }));
    s.exec(colocar({ i: 2, j: 0, openingTypeId: 'ot_porta08' }));
    expect(aberturas(s)).toHaveLength(2);
    expect(aberturas(s).map((e) => e.key.i).sort((a, b) => a - b)).toEqual([1, 2]);
    const linhas = instDe(s).addedLines ?? [];
    expect(linhas).toHaveLength(1);
    const id = linhas[0]!.id;
    const removidos = () => (instDe(s).removedSegments ?? []).filter((sg) => 'added' in sg.line && sg.line.added === id).map((sg) => sg.k).sort((a, b) => a - b);
    expect(removidos()).toEqual([0, 3]);
    s.exec({ type: 'removeCellOpening', wallId: 'w_ct', i: 1, j: 0 });
    expect(aberturas(s)).toHaveLength(1);
    expect(aberturas(s)[0]!.key).toMatchObject({ i: 2, j: 0 });
    expect(linhas.length).toBe(1);
    expect(removidos()).toEqual([0, 1, 3]);
    s.exec({ type: 'removeCellOpening', wallId: 'w_ct', i: 2, j: 0 });
    expect(aberturas(s)).toHaveLength(0);
    expect(instDe(s).addedLines ?? []).toHaveLength(0);
    expect(instDe(s).removedSegments ?? []).toHaveLength(0);
  });
});

describe('perfis configuráveis no tipo: montante × travessa, borda × interno e vidro estrutural', () => {
  const especPerfis = (): CurtainSpec => grade({
    profiles: {
      mullionBorder: { width: 0.08, materialId: 'mat_madeira' },
      mullionInterior: { width: 0.04, materialId: 'mat_vidro' },
      transomBorder: { width: 0.1, materialId: 'mat_aluminio' },
      transomInterior: { width: 0.03, materialId: 'mat_madeira' },
    },
  });

  it('largura e material diferentes nos quatro papéis, sem mudar o tipo base do projeto', () => {
    const p = createEmptyProject();
    const spec = especPerfis();
    expect(mullionEfetivo(p, spec, 'borderStart')?.profile.width).toBe(0.08);
    expect(mullionEfetivo(p, spec, 'borderStart')?.materialId).toBe('mat_madeira');
    expect(mullionEfetivo(p, spec, 'interiorVertical')?.profile.width).toBe(0.04);
    expect(mullionEfetivo(p, spec, 'interiorVertical')?.materialId).toBe('mat_vidro');
    expect(mullionEfetivo(p, spec, 'borderTop')?.profile.width).toBe(0.1);
    expect(mullionEfetivo(p, spec, 'borderTop')?.materialId).toBe('mat_aluminio');
    expect(mullionEfetivo(p, spec, 'interiorHorizontal')?.profile.width).toBe(0.03);
    expect(mullionEfetivo(p, spec, 'interiorHorizontal')?.materialId).toBe('mat_madeira');
    expect(p.mullionTypes ?? null).toBeNull();
  });

  it('vidro estrutural deixa os perfis internos quase invisíveis e mantém as bordas', () => {
    const p = createEmptyProject();
    const spec = especPerfis();
    spec.structuralGlazing = true;
    expect(mullionEfetivo(p, spec, 'interiorVertical')?.profile.width).toBe(0.012);
    expect(mullionEfetivo(p, spec, 'interiorHorizontal')?.profile.width).toBe(0.012);
    expect(mullionEfetivo(p, spec, 'interiorVertical')?.profile.depth).toBeLessThanOrEqual(0.02);
    expect(mullionEfetivo(p, spec, 'borderStart')?.profile.width).toBe(0.08);
    expect(mullionEfetivo(p, spec, 'borderTop')?.profile.width).toBe(0.1);
  });

  it('validação aceita os perfis e recusa largura não positiva', () => {
    const p = createEmptyProject();
    const wt = { ...base(), id: 'wt_ct', name: 'Cortina', family: 'curtain' as const, curtain: especPerfis(), layers: [{ function: 'structure' as const, materialId: 'mat_aluminio', thickness: 0.1, wraps: false }], strips: [], wrapInserts: 'none' as const, wrapEnds: 'none' as const };
    expect(curtainTypeIssue(wt, p, 'pt')).toBeNull();
    const ruim = { ...wt, curtain: grade({ profiles: { mullionInterior: { width: 0 } } }) };
    expect(curtainTypeIssue(ruim, p, 'pt')).not.toBeNull();
  });
});

describe('módulo regular automático e travessa principal alinhada a um nível', () => {
  it('distribui os montantes por igual na largura com o módulo alvo', () => {
    const r = moduloRegular(7.8, 1.3);
    expect(r.count).toBe(6);
    expect(r.modulo).toBeCloseTo(1.3, 9);
    expect(r.posicoes).toHaveLength(5);
    [1.3, 2.6, 3.9, 5.2, 6.5].forEach((v, i) => expect(r.posicoes[i]).toBeCloseTo(v, 9));
    const s = cenario({ regularModule: 1.3, u: { mode: 'fixedNumber', count: 4 } }, 7.8, 3);
    const res = resolverParede(s.project, paredeDe(s))!;
    expect(res.u).toHaveLength(5);
    [1.3, 2.6, 3.9, 5.2, 6.5].forEach((v, i) => expect(res.u[i]!.pos).toBeCloseTo(v, 9));
  });

  it('travessa principal alinhada à altura escolhida entra na grade do modelo', () => {
    const s = cenario({ v: { mode: 'fixedNumber', count: 1 }, mainTransomHeight: 2.4 }, 7.8, 6);
    const res = resolverParede(s.project, paredeDe(s))!;
    expect(res.v.map((l) => l.pos)).toEqual([2.4]);
  });

  it('travessa principal pode ser alinhada a um nível do projeto', () => {
    const s = new ProjectStore(novoProjeto());
    s.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_n2', name: 'Nível 2', elevation: 3 }) });
    const tipo: WallType = { ...base(), id: 'wt_ct', name: 'Cortina teste', family: 'curtain', curtain: grade({ v: { mode: 'fixedNumber', count: 1 }, mainTransomLevelId: 'lv_n2' }), layers: [], strips: [], wrapInserts: 'none', wrapEnds: 'none' };
    s.exec({ type: 'upsertWallType', wallType: tipo });
    s.exec({ type: 'addWall', wall: { ...makeWall({ id: 'w_ct', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 7.8, y: 0 }, height: 6 }), curtain: {} } });
    const res = resolverParede(s.project, paredeDe(s))!;
    expect(res.v.map((l) => l.pos)).toEqual([3]);
    expect(validateProject(s.project).filter((i) => i.code === 'curtain-type-invalid')).toEqual([]);
  });
});
