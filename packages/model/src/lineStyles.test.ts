import { describe, expect, it } from 'vitest';
import {
  LINE_STYLES_DEFAULT,
  ProjectStore,
  createEmptyProject,
  detailLineLabelPlacement,
  detailLineLengthText,
  detailLineShowsLength,
  detailLineStyleId,
  legacyLineStyleId,
  lineStyleFor,
  lineStyleIssues,
  lineStyleUsage,
  lineLabelSpec,
  lineStylesOf,
  migrateProject,
  serializeProject,
  unitsOf,
  type DetailLine,
} from './index.ts';

const LV0 = 'lv_0';
const linha = (id: string, extra: Partial<DetailLine> = {}): DetailLine => ({ id, a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, ...extra });

function comLinhas(...ls: DetailLine[]): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  for (const item of ls) s.exec({ type: 'addDetailLine', levelId: LV0, item });
  return s;
}

describe('estilos de linha: padrões', () => {
  it('traz os nove estilos embutidos, só Medida mostra comprimento', () => {
    const p = createEmptyProject();
    const nomes = lineStylesOf(p).map((s) => s.name);
    expect(nomes).toEqual(['Fina', 'Média', 'Grossa', 'Oculta', 'Eixo', 'Projeção acima', 'Demolir', 'Limite de lote', 'Medida']);
    expect(LINE_STYLES_DEFAULT.filter((s) => s.showLength).map((s) => s.name)).toEqual(['Medida']);
    expect(LINE_STYLES_DEFAULT.every((s) => lineStyleIssues(s).length === 0)).toBe(true);
    expect(LINE_STYLES_DEFAULT.find((s) => s.name === 'Eixo')!.pattern).toBe('dash-dot');
  });

  it('valida peso, cor, padrão e nome', () => {
    const base = LINE_STYLES_DEFAULT[0]!;
    expect(lineStyleIssues({ ...base, weight: 0 }).length).toBe(1);
    expect(lineStyleIssues({ ...base, weight: 17 }).length).toBe(1);
    expect(lineStyleIssues({ ...base, weight: 2.5 }).length).toBe(1);
    expect(lineStyleIssues({ ...base, color: 'red' }).length).toBe(1);
    expect(lineStyleIssues({ ...base, name: '  ' }).length).toBe(1);
    expect(lineStyleIssues({ ...base, pattern: 'zigzag' as never }).length).toBe(1);
    expect(lineStyleIssues({ ...base, color: '#a1B2c3' })).toEqual([]);
  });
});

describe('estilos de linha: migração de arquivo antigo', () => {
  it('solid → Fina, dashed → Oculta, dotted → Demolir (pontilhado); sem style = Fina', () => {
    expect(legacyLineStyleId('solid')).toBe('ls_fina');
    expect(legacyLineStyleId('dashed')).toBe('ls_oculta');
    expect(legacyLineStyleId('dotted')).toBe('ls_demolir');
    expect(legacyLineStyleId(undefined)).toBe('ls_fina');
    expect(detailLineStyleId({ style: 'dashed' })).toBe('ls_oculta');
    expect(detailLineStyleId({ style: 'dashed', styleId: 'ls_eixo' })).toBe('ls_eixo');
    const p = createEmptyProject();
    expect(lineStyleFor(p, { style: 'dotted' }).pattern).toBe('dotted');
    expect(lineStyleFor(p, { style: 'dashed' }).pattern).toBe('dashed');
    expect(lineStyleFor(p, { styleId: 'sumiu' }).id).toBe('ls_fina');
  });

  it('abre arquivo salvo com `style` antigo (sem estilos no projeto) e continua desenhando com o equivalente', () => {
    const s = comLinhas(linha('a', { style: 'dashed' }), linha('b', { style: 'dotted' }), linha('c', { style: 'solid' }));
    const volta = migrateProject(JSON.parse(serializeProject(s.project)));
    const ls = volta.levels.find((l) => l.id === LV0)!.detailLines!;
    expect(ls.map((l) => lineStyleFor(volta, l).name)).toEqual(['Oculta', 'Demolir', 'Fina']);
    expect(volta.lineStyles).toBeUndefined();
    expect(lineStyleUsage(volta)).toEqual({ ls_oculta: 1, ls_demolir: 1, ls_fina: 1 });
  });

  it('estilos do projeto fazem a viagem de ida e volta', () => {
    const s = comLinhas(linha('a'));
    s.exec({ type: 'upsertLineStyle', style: { id: 'ls_u1', name: 'Meu', weight: 4, color: '#112233', pattern: 'hidden', showLength: true } });
    const volta = migrateProject(JSON.parse(serializeProject(s.project)));
    expect(volta.lineStyles!.find((x) => x.id === 'ls_u1')).toMatchObject({ weight: 4, color: '#112233', pattern: 'hidden', showLength: true });
    expect(volta.lineStyles!.length).toBe(LINE_STYLES_DEFAULT.length + 1);
  });
});

describe('estilos de linha: comandos', () => {
  it('criar semeia os embutidos, edita por id, recusa nome repetido e desfaz', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'upsertLineStyle', style: { id: 'ls_u1', name: ' Novo ', weight: 3, color: 'auto', pattern: 'dashed' } });
    expect(s.project.lineStyles!.at(-1)!.name).toBe('Novo');
    s.exec({ type: 'upsertLineStyle', style: { id: 'ls_u1', name: 'Renomeado', weight: 5, color: '#ff0000', pattern: 'dotted' } });
    expect(s.project.lineStyles!.filter((x) => x.id === 'ls_u1')).toHaveLength(1);
    expect(s.project.lineStyles!.find((x) => x.id === 'ls_u1')!.weight).toBe(5);
    expect(() => s.exec({ type: 'upsertLineStyle', style: { id: 'ls_u2', name: 'renomeado', weight: 1, color: 'auto', pattern: 'solid' } })).toThrow();
    expect(() => s.exec({ type: 'upsertLineStyle', style: { id: 'ls_u3', name: 'Ruim', weight: 99, color: 'auto', pattern: 'solid' } })).toThrow();
    s.undo();
    expect(s.project.lineStyles!.find((x) => x.id === 'ls_u1')!.weight).toBe(3);
    s.undo();
    expect(s.project.lineStyles).toBeUndefined();
  });

  it('excluir estilo sem uso funciona; em uso exige reatribuir e troca as linhas de todas as vistas, num só passo', () => {
    const s = comLinhas(linha('a', { styleId: 'ls_eixo' }), linha('b', { style: 'dashed' }), linha('c', { styleId: 'ls_media' }));
    s.exec({ type: 'removeLineStyle', id: 'ls_projecao' });
    expect(lineStylesOf(s.project).some((x) => x.id === 'ls_projecao')).toBe(false);
    expect(() => s.exec({ type: 'removeLineStyle', id: 'ls_eixo' })).toThrow();
    expect(() => s.exec({ type: 'removeLineStyle', id: 'ls_eixo', reassignTo: 'ls_eixo' })).toThrow();
    expect(() => s.exec({ type: 'removeLineStyle', id: 'ls_eixo', reassignTo: 'nao-existe' })).toThrow();
    s.exec({ type: 'removeLineStyle', id: 'ls_eixo', reassignTo: 'ls_media' });
    // linha de arquivo antigo (dashed = Oculta) também é reatribuída quando o estilo dela é excluído
    s.exec({ type: 'removeLineStyle', id: 'ls_oculta', reassignTo: 'ls_grossa' });
    const ls = s.project.levels.find((l) => l.id === LV0)!.detailLines!;
    expect(ls.map((l) => detailLineStyleId(l))).toEqual(['ls_media', 'ls_grossa', 'ls_media']);
    expect(ls.some((l) => 'style' in l && l.style !== undefined)).toBe(false);
    s.undo();
    expect(s.project.levels.find((l) => l.id === LV0)!.detailLines!.map((l) => detailLineStyleId(l))).toEqual(['ls_media', 'ls_oculta', 'ls_media']);
  });

  it('reatribui também linhas de planta de disciplina e de corte; nunca exclui o último', () => {
    const base = createEmptyProject();
    const anot = (l: DetailLine) => ({ dimensions: [], texts: [], detailLines: [l], detailRegions: [], tags: [] });
    base.planViews = [{ id: 'pv1', levelId: LV0, annotations: anot(linha('p', { styleId: 'ls_lote' })) }] as never;
    base.views = [{ id: 'v1', annotations: anot(linha('s', { styleId: 'ls_lote' })) }] as never;
    const s = new ProjectStore(base);
    s.exec({ type: 'addDetailLine', levelId: LV0, item: linha('x', { styleId: 'ls_lote' }) });
    expect(lineStyleUsage(s.project)).toEqual({ ls_lote: 3 });
    for (const st of LINE_STYLES_DEFAULT.filter((x) => x.id !== 'ls_lote' && x.id !== 'ls_fina')) s.exec({ type: 'removeLineStyle', id: st.id });
    s.exec({ type: 'removeLineStyle', id: 'ls_lote', reassignTo: 'ls_fina' });
    expect(lineStylesOf(s.project).map((x) => x.id)).toEqual(['ls_fina']);
    expect(lineStyleUsage(s.project)).toEqual({ ls_fina: 3 });
    expect(() => s.exec({ type: 'removeLineStyle', id: 'ls_fina' })).toThrow();
  });
});

describe('estilos de linha: rótulo de comprimento', () => {
  it('a linha manda sobre o estilo; sem ajuste herda', () => {
    expect(detailLineShowsLength({}, { showLength: true })).toBe(true);
    expect(detailLineShowsLength({}, {})).toBe(false);
    expect(detailLineShowsLength({ showLength: false }, { showLength: true })).toBe(false);
    expect(detailLineShowsLength({ showLength: true }, {})).toBe(true);
  });

  it('texto com as unidades e casas do projeto; arco usa o comprimento do arco', () => {
    const p = createEmptyProject();
    expect(detailLineLengthText(linha('a'), unitsOf(p))).toBe('4,00 m');
    const semicirculo: DetailLine = { id: 'arc', a: { x: 0, y: 0 }, b: { x: 2, y: 0 }, sag: 1 };
    expect(detailLineLengthText(semicirculo, unitsOf(p))).toBe('3,14 m');
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'setSettings', patch: { units: { length: { unit: 'cm', decimals: 1 } } } });
    expect(detailLineLengthText(linha('a'), unitsOf(s.project))).toBe('400,0 cm');
  });

  it('rotação sempre legível (nunca de cabeça para baixo) e o "cima" fica à esquerda da direção legível', () => {
    const rot = (b: { x: number; y: number }): number => detailLineLabelPlacement({ id: 'r', a: { x: 0, y: 0 }, b }).rotation;
    expect(rot({ x: 4, y: 0 })).toBeCloseTo(0);
    expect(rot({ x: -4, y: 0 })).toBeCloseTo(0);
    expect(rot({ x: 1, y: 1 })).toBeCloseTo(45);
    expect(rot({ x: -1, y: -1 })).toBeCloseTo(45);
    expect(rot({ x: -1, y: 1 })).toBeCloseTo(-45);
    expect(rot({ x: 0, y: 3 })).toBeCloseTo(90);
    expect(rot({ x: 0, y: -3 })).toBeCloseTo(90);
    for (let g = -179; g <= 180; g += 7) {
      const r = detailLineLabelPlacement({ id: 'r', a: { x: 0, y: 0 }, b: { x: Math.cos((g * Math.PI) / 180), y: Math.sin((g * Math.PI) / 180) } });
      expect(r.rotation).toBeGreaterThan(-90);
      expect(r.rotation).toBeLessThanOrEqual(90);
      expect(r.up.y).toBeGreaterThan(-1e-9);
    }
    const reta = detailLineLabelPlacement({ id: 'r', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } });
    expect(reta.mid).toEqual({ x: 2, y: 0 });
    expect(reta.up.y).toBeCloseTo(1);
  });

  it('no arco o rótulo fica no meio do arco, com a tangente de lá', () => {
    // semicírculo de (0,0) a (2,0), flecha 1 para a esquerda de a→b: passa por (1,1); tangente horizontal no topo
    const r = detailLineLabelPlacement({ id: 'arc', a: { x: 0, y: 0 }, b: { x: 2, y: 0 }, sag: 1 });
    expect(r.mid.x).toBeCloseTo(1, 1);
    expect(r.mid.y).toBeCloseTo(1, 1);
    expect(Math.abs(r.rotation)).toBeLessThan(10);
  });
});

describe('tipo de linha: texto do comprimento configurado como o de uma cota', () => {
  const unidades = unitsOf(createEmptyProject());
  const base = LINE_STYLES_DEFAULT.find((x) => x.id === 'ls_medida')!;

  it('unidade, casas, prefixo e sufixo do tipo valem; o sufixo substitui a unidade', () => {
    const l = linha('a');
    expect(detailLineLengthText(l, unidades, base)).toBe('4,00 m');
    expect(detailLineLengthText(l, unidades, { ...base, unit: 'cm', precision: 1 })).toBe('400,0 cm');
    expect(detailLineLengthText(l, unidades, { ...base, unit: 'mm', precision: 0 })).toBe('4000 mm');
    expect(detailLineLengthText(l, unidades, { ...base, prefix: 'L=', precision: 3 })).toBe('L=4,000 m');
    expect(detailLineLengthText(l, unidades, { ...base, suffix: ' (ref.)', precision: 1 })).toBe('4,0 (ref.)');
  });

  it('tamanho, fonte e afastamento herdam do estilo de cotas do projeto e o tipo sobrepõe', () => {
    const p = createEmptyProject();
    const dim = p.settings.dimensionStyle;
    const herdado = lineLabelSpec(p, base);
    expect(herdado.textMm).toBe(dim?.textHeight ?? 2.5);
    expect(herdado.font).toBeTruthy();
    expect(herdado.offsetMm).toBe(0.8);
    expect(lineLabelSpec(p, { ...base, textMm: 4, font: 'monospace', textOffsetMm: 2 })).toEqual({ textMm: 4, font: 'monospace', offsetMm: 2 });
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'setSettings', patch: { dimensionStyle: { textHeight: 3.5, font: 'serif' } } });
    expect(lineLabelSpec(s.project, base)).toMatchObject({ textMm: 3.5, font: 'serif' });
  });

  it('valida os campos do texto e grava o tipo completo (ida e volta)', () => {
    expect(lineStyleIssues({ ...base, textMm: 0 }).length).toBe(1);
    expect(lineStyleIssues({ ...base, textMm: 13 }).length).toBe(1);
    expect(lineStyleIssues({ ...base, unit: 'km' as never }).length).toBe(1);
    expect(lineStyleIssues({ ...base, precision: 4 as never }).length).toBe(1);
    expect(lineStyleIssues({ ...base, prefix: 'x'.repeat(13) }).length).toBe(1);
    expect(lineStyleIssues({ ...base, textOffsetMm: -1 }).length).toBe(1);
    expect(lineStyleIssues({ ...base, textMm: 3, unit: 'cm', precision: 0, prefix: 'L=', suffix: 'm', textOffsetMm: 0, font: 'serif' })).toEqual([]);
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'upsertLineStyle', style: { ...base, id: 'ls_u1', name: 'Texto', textMm: 3, unit: 'cm', precision: 1, prefix: 'L=', textOffsetMm: 1.5, font: 'serif' } });
    const volta = migrateProject(JSON.parse(serializeProject(s.project)));
    expect(volta.lineStyles!.find((x) => x.id === 'ls_u1')).toMatchObject({ textMm: 3, unit: 'cm', precision: 1, prefix: 'L=', textOffsetMm: 1.5, font: 'serif' });
    expect(() => s.exec({ type: 'upsertLineStyle', style: { ...base, id: 'ls_u2', name: 'Ruim', textMm: 99 } })).toThrow();
  });
});
