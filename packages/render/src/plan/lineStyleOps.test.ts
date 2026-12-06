import { describe, expect, it } from 'vitest';
import { LINE_STYLES_DEFAULT, ProjectStore, createEmptyProject, lineWeightMm, graphicsOf, type DetailLine } from '@hestia/model';
import { resolverRotulo } from './zoomOps.ts';
import { noteOps } from './notes.ts';
import { defaultPaint } from './style.ts';
import { LINE_PATTERN_CYCLES, lengthLabelOffsetM, pedacosDoPadrao } from './lineStyleOps.ts';

const LV0 = 'lv_0';
const ZOOM = 40;
const SCALE = 100;
const MM_M = SCALE / 1000;
const LOOK = { ink: '#101010', select: '#f00', selection: [] as string[] };
const linha = (id: string, extra: Partial<DetailLine> = {}): DetailLine => ({ id, a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, ...extra });

function ops(line: DetailLine, look = LOOK, mutate?: (s: ProjectStore) => void) {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addDetailLine', levelId: LV0, item: line });
  mutate?.(s);
  return noteOps(s.project, LV0, defaultPaint('annotation', ZOOM), look, SCALE);
}
const comprimentoDe = (pts: { x: number; y: number }[]): number => pts.slice(1).reduce((t, q, i) => t + Math.hypot(q.x - pts[i]!.x, q.y - pts[i]!.y), 0);

describe('linha de detalhe: estilo no desenho', () => {
  it('contínua: um traço só, na tinta do tema e no peso do estilo (mm de papel da tabela do projeto)', () => {
    const o = ops(linha('a', { styleId: 'ls_grossa' }));
    expect(o.strokes).toHaveLength(1);
    expect(o.strokes[0]!.color).toBe('#101010');
    expect(o.strokes[0]!.papel!.mm).toBe(lineWeightMm(graphicsOf(createEmptyProject()).lineWeights, 6, SCALE));
    expect(o.labels).toHaveLength(0);
  });

  it('o peso acompanha a escala (tabela de pesos), e a cor do estilo vale', () => {
    const o = ops(linha('a', { styleId: 'ls_eixo' }));
    expect(o.strokes.every((s) => s.color === '#c0392b')).toBe(true);
    const fino = ops(linha('a', { styleId: 'ls_fina' })).strokes[0]!.papel!.mm;
    const grosso = ops(linha('a', { styleId: 'ls_grossa' })).strokes[0]!.papel!.mm;
    expect(grosso).toBeGreaterThan(fino);
  });

  it('padrões em mm de papel: tracejada tem traço de 4 mm e vão de 2 mm na escala 1:100 (0,4 m e 0,2 m)', () => {
    const p = pedacosDoPadrao([{ x: 0, y: 0 }, { x: 4, y: 0 }], 'dashed', MM_M);
    const [on, off] = LINE_PATTERN_CYCLES.dashed;
    expect(comprimentoDe(p[0]!)).toBeCloseTo(on! * MM_M, 9);
    expect(p[1]![0]!.x - p[0]![1]!.x).toBeCloseTo(off! * MM_M, 9);
    expect(p.length).toBe(Math.ceil(4 / ((on! + off!) * MM_M)));
    // o mesmo padrão em escala 1:50 mede a metade em metros (papel igual)
    const p50 = pedacosDoPadrao([{ x: 0, y: 0 }, { x: 4, y: 0 }], 'dashed', 50 / 1000);
    expect(comprimentoDe(p50[0]!)).toBeCloseTo(on! * 0.05, 9);
  });

  it('traço-ponto alterna traço longo e pontinho; pontilhada e oculta geram pedaços; contínua é inteira', () => {
    const eixo = pedacosDoPadrao([{ x: 0, y: 0 }, { x: 8, y: 0 }], 'dash-dot', MM_M);
    expect(comprimentoDe(eixo[0]!)).toBeCloseTo(6 * MM_M, 9);
    expect(comprimentoDe(eixo[1]!)).toBeCloseTo(0.5 * MM_M, 9);
    expect(comprimentoDe(eixo[2]!)).toBeCloseTo(6 * MM_M, 9);
    expect(pedacosDoPadrao([{ x: 0, y: 0 }, { x: 4, y: 0 }], 'dotted', MM_M).length).toBeGreaterThan(10);
    expect(pedacosDoPadrao([{ x: 0, y: 0 }, { x: 4, y: 0 }], 'hidden', MM_M).length).toBeGreaterThan(10);
    expect(pedacosDoPadrao([{ x: 0, y: 0 }, { x: 4, y: 0 }], 'solid', MM_M)).toHaveLength(1);
  });

  it('o padrão acompanha o arco sem quebrar nos vértices (soma dos pedaços ~ metade do ciclo)', () => {
    const o = ops(linha('arc', { b: { x: 2, y: 0 }, sag: 1, styleId: 'ls_oculta' }));
    expect(o.strokes.length).toBeGreaterThanOrEqual(5);
    const total = o.strokes.reduce((t, s) => t + comprimentoDe(s.pts), 0);
    const arcLen = Math.PI; // semicírculo de raio 1
    const [on, off] = LINE_PATTERN_CYCLES.dashed;
    expect(total).toBeGreaterThan(arcLen * (on! / (on! + off!)) - 0.45);
    expect(total).toBeLessThan(arcLen * (on! / (on! + off!)) + 0.45);
  });

  it('arquivo antigo: style dashed desenha tracejado (estilo Oculta) sem migrar o arquivo', () => {
    const o = ops(linha('a', { style: 'dashed' }));
    expect(o.strokes.length).toBeGreaterThan(5);
    const solido = ops(linha('b', { style: 'solid' }));
    expect(solido.strokes).toHaveLength(1);
  });

  it('selecionada: cor de seleção e traço mais grosso', () => {
    const normal = ops(linha('a', { styleId: 'ls_fina' })).strokes[0]!;
    const sel = ops(linha('a', { styleId: 'ls_fina' }), { ...LOOK, selection: ['a'] }).strokes[0]!;
    expect(sel.color).toBe('#f00');
    expect(sel.widthPx).toBeGreaterThan(normal.widthPx);
  });
});

describe('linha de detalhe: rótulo de comprimento', () => {
  it('estilo Medida mostra o comprimento acima da linha, centrado, em mm de papel', () => {
    const o = ops(linha('a', { styleId: 'ls_medida' }));
    expect(o.labels).toHaveLength(1);
    const l = o.labels[0]!;
    expect(l.text).toBe('4,00 m');
    expect(l.center).toBe(true);
    expect(l.rotation).toBeCloseTo(0);
    expect(l.at.x).toBeCloseTo(2);
    expect(l.at.y).toBeGreaterThan(0);
    expect(resolverRotulo(l, ZOOM).fontPx).toBeGreaterThan(5);
  });

  it('o ajuste da linha manda: força ligar no estilo Fina e desligar na Medida', () => {
    expect(ops(linha('a', { styleId: 'ls_fina', showLength: true })).labels).toHaveLength(1);
    expect(ops(linha('a', { styleId: 'ls_medida', showLength: false })).labels).toHaveLength(0);
    expect(ops(linha('a', { styleId: 'ls_fina' })).labels).toHaveLength(0);
  });

  it('o padrão do estilo editado vale (showLength ligado numa Fina nova)', () => {
    const o = ops(linha('a', { styleId: 'ls_u1' }), LOOK, (s) =>
      s.exec({ type: 'upsertLineStyle', style: { id: 'ls_u1', name: 'Minha', weight: 2, color: '#00ff00', pattern: 'solid', showLength: true } }));
    expect(o.labels).toHaveLength(1);
    expect(o.labels[0]!.color).toBe('#00ff00');
    expect(o.strokes[0]!.color).toBe('#00ff00');
  });

  it('acompanha a inclinação da linha e nunca fica de cabeça para baixo', () => {
    const ate = (b: { x: number; y: number }) => ops(linha('a', { styleId: 'ls_medida', b })).labels[0]!;
    expect(ate({ x: 3, y: 3 }).rotation).toBeCloseTo(45);
    expect(ate({ x: -3, y: -3 }).rotation).toBeCloseTo(45);
    expect(ate({ x: -3, y: 3 }).rotation).toBeCloseTo(-45);
    expect(ate({ x: 0, y: -5 }).rotation).toBeCloseTo(90);
    // "acima": lado esquerdo da direção legível; para a linha a 45°, o texto sobe e vai para a esquerda do meio
    const l = ate({ x: 3, y: 3 });
    expect(l.at.y - 1.5).toBeGreaterThan(0);
    expect(l.at.x - 1.5).toBeLessThan(0);
  });

  it('arco: texto com o comprimento do arco, no meio do arco', () => {
    const l = ops(linha('arc', { b: { x: 2, y: 0 }, sag: 1, styleId: 'ls_medida' })).labels[0]!;
    expect(l.text).toBe('3,14 m');
    expect(l.at.x).toBeCloseTo(1, 1);
    expect(l.at.y).toBeGreaterThan(1);
    expect(Math.abs(l.rotation!)).toBeLessThan(10);
  });

  it('segue as unidades do projeto e atualiza ao mudar a linha', () => {
    const cm = ops(linha('a', { styleId: 'ls_medida' }), LOOK, (s) => s.exec({ type: 'setSettings', patch: { units: { length: { unit: 'cm', decimals: 1 } } } }));
    expect(cm.labels[0]!.text).toBe('400,0 cm');
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addDetailLine', levelId: LV0, item: linha('a', { styleId: 'ls_medida' }) });
    s.exec({ type: 'updateDetailLine', levelId: LV0, id: 'a', patch: { b: { x: 6, y: 0 } } });
    expect(noteOps(s.project, LV0, defaultPaint('annotation', ZOOM), LOOK, SCALE).labels[0]!.text).toBe('6,00 m');
  });

  it('o estilo Medida embutido é o único com rótulo por padrão', () => {
    expect(LINE_STYLES_DEFAULT.filter((x) => x.showLength).map((x) => x.id)).toEqual(['ls_medida']);
  });
});

describe('linha de detalhe: texto configurado pelo tipo e afastamento da caixa girada', () => {
  const comTipo = (extra: Record<string, unknown>, b = { x: 4, y: 0 }, mutate?: (s: ProjectStore) => void) =>
    ops(linha('a', { styleId: 'ls_u1', b }), LOOK, (s) => {
      s.exec({ type: 'upsertLineStyle', style: { id: 'ls_u1', name: 'T', weight: 1, color: 'auto', pattern: 'solid', showLength: true, ...extra } });
      mutate?.(s);
    });

  it('prefixo, sufixo, unidade e casas do tipo chegam ao texto; altura e fonte ao rótulo', () => {
    const l = comTipo({ prefix: 'L=', unit: 'cm', precision: 1, textMm: 4, font: 'monospace' }).labels[0]!;
    expect(l.text).toBe('L=400,0 cm');
    expect(l.fontFamily).toBe('monospace');
    expect(l.papel!.fontMm).toBe(4);
  });

  it('sem ajuste no tipo, vale a altura e a fonte do estilo de cotas do projeto', () => {
    const l = comTipo({}, { x: 4, y: 0 }, (s) => s.exec({ type: 'setSettings', patch: { dimensionStyle: { textHeight: 3.5, font: 'serif' } } })).labels[0]!;
    expect(l.papel!.fontMm).toBe(3.5);
    expect(l.fontFamily).toBe('serif');
  });

  it('afastamento do tipo move o texto para longe da linha', () => {
    const perto = comTipo({ textOffsetMm: 0 }).labels[0]!;
    const longe = comTipo({ textOffsetMm: 5 }).labels[0]!;
    expect(longe.at.y - perto.at.y).toBeCloseTo(5 * MM_M, 9);
  });

  it('a distância ao longo da normal respeita a caixa girada: cresce com a inclinação (0 e 90 graus iguais, 45 graus maior)', () => {
    const spec = { textMm: 2.5, offsetMm: 0.8 };
    const d0 = lengthLabelOffsetM(spec, 0, SCALE);
    expect(lengthLabelOffsetM(spec, 90, SCALE)).toBeCloseTo(d0, 12);
    expect(lengthLabelOffsetM(spec, -90, SCALE)).toBeCloseTo(d0, 12);
    const d45 = lengthLabelOffsetM(spec, 45, SCALE);
    expect(d45).toBeGreaterThan(d0);
    expect(lengthLabelOffsetM(spec, -45, SCALE)).toBeCloseTo(d45, 12);
    // meia altura da caixa (1,2 x corpo) mais o afastamento, em mm de papel na escala 1:100
    expect(d0).toBeCloseTo((2.5 * 0.6 + 0.8) * MM_M, 9);
  });

  it('na linha a 45 graus o centro do texto fica a essa distância do meio, sobre a normal', () => {
    const l = comTipo({}, { x: 3, y: 3 }).labels[0]!;
    const d = Math.hypot(l.at.x - 1.5, l.at.y - 1.5);
    expect(d).toBeCloseTo(lengthLabelOffsetM({ textMm: 2.5, offsetMm: 0.8 }, 45, SCALE), 6);
    const horizontal = comTipo({}).labels[0]!;
    expect(d).toBeGreaterThan(Math.hypot(horizontal.at.x - 2, horizontal.at.y));
  });
});
