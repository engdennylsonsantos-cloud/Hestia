import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeSection, servicoTerreno, type LinhaCorteTN, type SectionResult } from '@hestia/engine';
import { ProjectStore, createEmptyProject, makeLot, makeTerrain, type Id, type Lot, type Project, type SheetViewport } from '@hestia/model';
import { LIGHT } from '../plan/types.ts';
import { buildSectionDrawList, type SectionInput } from './build.ts';
import { cruzamentosDasDivisas, loteCorteOps, rotuloDivisa, textoDivisa, textoLadoDivisa } from './lote.ts';
import { defaultPaint } from '../plan/style.ts';
import { sectionPartsOf } from '../sheet/viewports.ts';

const lados = () => [
  { papel: 'frente' as const, recuo: 0 },
  { papel: 'lateral' as const, recuo: 0 },
  { papel: 'fundo' as const, recuo: 0 },
  { papel: 'lateral' as const, recuo: 0 },
];

function loteL1(): Omit<Lot, 'order'> {
  return makeLot({
    id: 'lt1',
    levelId: 'lv_0',
    contorno: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 30 }, { x: 0, y: 30 }],
    lados: lados(),
  });
}

function projetoLote(): Project {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addLot', lot: loteL1() });
  return s.project;
}

/** Corte vertical em x = 6 atravessando a frente (y = 0, s = 5) e o fundo (y = 30, s = 35) do lote. */
const linhaCorte = { a: { x: 6, y: -5 }, b: { x: 6, y: 35 }, depth: 1 };

function entrada(p: Project, s: SectionResult, extra: Partial<SectionInput> = {}): SectionInput {
  return {
    project: p,
    section: s,
    viewport: { cx: 20, cy: 1.5, zoom: 60, width: 800, height: 600 },
    theme: LIGHT,
    dark: false,
    showGrid: false,
    ...extra,
  };
}

const marcasVerticais = (r: { strokes: Array<{ pts: Array<{ x: number; y: number }>; closed: boolean }> }, x: number) =>
  r.strokes.filter((st) => st.closed === false && st.pts.length === 2 && st.pts[0]!.x === x && st.pts[1]!.x === x);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('marca da divisa no corte e na elevação', () => {
  it('cruzamentos do plano com o contorno: frente na entrada e fundo na saída, com o lado certo', () => {
    const p = projetoLote();
    const c = cruzamentosDasDivisas(p, linhaCorte);
    expect(c.map((x) => [x.loteId, x.s, x.papel])).toEqual([
      ['lt1', 5, 'frente'],
      ['lt1', 35, 'fundo'],
    ]);
    expect(c.map((x) => [x.x, x.y])).toEqual([[6, 0], [6, 30]]);
  });

  it('desenha um traço vertical em cada cruzamento, com o rótulo "divisa" e o lado', () => {
    const p = projetoLote();
    const s = computeSection(p, linhaCorte);
    const r = buildSectionDrawList(entrada(p, s));
    expect(marcasVerticais(r, 5)).toHaveLength(1);
    expect(marcasVerticais(r, 35)).toHaveLength(1);
    const marcas = r.strokes.filter((st) => !st.closed && st.pts.length === 2 && (st.pts[0]!.x === 5 || st.pts[0]!.x === 35));
    for (const m of marcas) {
      expect(m.pts[0]!.y).toBe(0);
      expect(m.pts[1]!.y).toBeGreaterThan(0);
    }
    const rotulos = r.labels.map((l) => l.text).filter((t) => t.includes('divisa'));
    expect(rotulos.sort()).toEqual(['divisa: frente', 'divisa: fundo']);
  });

  it('coerente com o terreno cortado: a marca parte da cota da superfície do terreno naquele s', () => {
    // Terreno em rampa: 10,25 em s = 0 e 12,25 em s = 20 (0,10 m/m).
    const rampa: LinhaCorteTN[] = [
      { terrenoId: 'tn1', papel: 'cortado', fechada: true, pontos: [{ s: 0, z: 10.25 }, { s: 20, z: 12.25 }, { s: 20, z: 7.25 }, { s: 0, z: 7.25 }] },
    ];
    vi.spyOn(servicoTerreno(), 'corte').mockReturnValue(rampa);
    const st = new ProjectStore(createEmptyProject());
    st.exec({ type: 'addTerrain', terrain: makeTerrain({ id: 'tn1', levelId: 'lv_0' }) });
    st.exec({ type: 'addLot', lot: { ...loteL1(), contorno: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 20 }, { x: 0, y: 20 }], lados: lados() } });
    const linha = { a: { x: -2, y: 10 }, b: { x: 12, y: 10 }, depth: 1 };
    const s = computeSection(st.project, linha);
    const r = buildSectionDrawList(entrada(st.project, s));
    // Cruzamentos em s = 2 (lado x = 0) e s = 12 (lado x = 10); a rampa vale 10,45 e 11,45 nesses s.
    const m2 = marcasVerticais(r, 2)[0]!;
    const m12 = marcasVerticais(r, 12)[0]!;
    expect(m2.pts[0]!.y).toBeCloseTo(10.45, 6);
    expect(m12.pts[0]!.y).toBeCloseTo(11.45, 6);
    expect(m2.pts[1]!.y).toBeGreaterThan(m2.pts[0]!.y);
    expect(m12.pts[1]!.y).toBeGreaterThan(m12.pts[0]!.y);
  });

  it('categoria lot desligada na vista de corte/elevação some com a marca; outra categoria desligada não afeta', () => {
    const p = projetoLote();
    const s = computeSection(p, linhaCorte);
    const st = new ProjectStore(p);
    st.exec({ type: 'setSectionGraphics', patch: { overrides: { lot: { visible: false } } } } as never);
    const semLot = buildSectionDrawList(entrada(st.project, s));
    expect(marcasVerticais(semLot, 5)).toHaveLength(0);
    expect(marcasVerticais(semLot, 35)).toHaveLength(0);
    expect(semLot.labels.some((l) => l.text.includes('divisa'))).toBe(false);
    const st2 = new ProjectStore(p);
    st2.exec({ type: 'setSectionGraphics', patch: { overrides: { wall: { visible: false } } } } as never);
    const semParede = buildSectionDrawList(entrada(st2.project, s));
    expect(marcasVerticais(semParede, 5)).toHaveLength(1);
    expect(marcasVerticais(semParede, 35)).toHaveLength(1);
  });

  it('lote oculto na vista (Hide in View) não desenha a marca', () => {
    const p = projetoLote();
    const s = computeSection(p, linhaCorte);
    const r = buildSectionDrawList(entrada(p, s, { hidden: new Set<Id>(['lt1']) }));
    expect(marcasVerticais(r, 5)).toHaveLength(0);
    expect(marcasVerticais(r, 35)).toHaveLength(0);
    expect(r.labels.some((l) => l.text.includes('divisa'))).toBe(false);
  });

  it('textos da marca nos sete idiomas e idioma no desenho (pt/en)', () => {
    expect(rotuloDivisa('pt', 'frente')).toBe('divisa: frente');
    expect(rotuloDivisa('en', 'fundo')).toBe('property line: rear');
    expect(rotuloDivisa('es', 'lateral')).toBe('lindero: lateral');
    expect(rotuloDivisa('de', 'frente')).toBe('Grundstücksgrenze: Vorderseite');
    expect(rotuloDivisa('fr', 'fundo')).toBe('limite de propriété: arrière');
    expect(rotuloDivisa('it', 'frente')).toBe('confine: fronte');
    expect(rotuloDivisa('pl', 'lateral')).toBe('granica działki: bok');
    expect(textoDivisa('en')).toBe('property line');
    expect(textoLadoDivisa('de', 'fundo')).toBe('Rückseite');
    const p = projetoLote();
    const s = computeSection(p, linhaCorte);
    const r = buildSectionDrawList(entrada(p, s, { lang: 'en' }));
    expect(r.labels.map((l) => l.text).filter((t) => t.includes('property line')).sort()).toEqual(['property line: front', 'property line: rear']);
  });

  it('a prancha herda a marca do corte/elevação', () => {
    const st = new ProjectStore(createEmptyProject());
    st.exec({ type: 'addLot', lot: loteL1() });
    st.exec({ type: 'addView', view: { id: 'sec1', name: 'Corte', kind: 'section', ...linhaCorte } as never });
    const vp: SheetViewport = {
      id: 'v1',
      view: { kind: 'section', sectionId: 'sec1' },
      at: { x: 0, y: 0 },
      size: { w: 200, h: 150 },
      scale: 100,
    } as SheetViewport;
    const parts = sectionPartsOf(st.project, 'sec1', vp);
    expect(parts.texts.some((t) => t.text.includes('divisa'))).toBe(true);
    expect(parts.paths.length).toBeGreaterThan(0);
  });

  it('loteCorteOps diretamente: sem plano ou sem visibilidade devolve vazio', () => {
    const p = projetoLote();
    const s = computeSection(p, linhaCorte);
    expect(loteCorteOps(p, { ...s, plano: undefined } as unknown as SectionResult, LIGHT, false, undefined, defaultPaint('lot', 60), 100)).toEqual({ strokes: [], labels: [] });
    expect(loteCorteOps(p, s, LIGHT, false, undefined, { ...defaultPaint('lot', 60), visible: false }, 100)).toEqual({ strokes: [], labels: [] });
  });
});
