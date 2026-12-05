import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPENING_TYPES,
  openingFamilyOf,
  openingLeaves,
  openingShapeOf,
  openingShapeProblems,
  openingTypeIssue,
  outline,
  validateOpeningShape,
  type OpeningType,
} from './index.ts';
import { compositionIssue } from './openingCompositionRules.ts';
import { compositionSpan, resolveLayout } from './openingCompositionLayout.ts';
import { openingName } from './i18n.ts';

const porId = (id: string): OpeningType => DEFAULT_OPENING_TYPES.find((t) => t.id === id)!;

interface Simples {
  id: string;
  code: string;
  name: string;
  width: number;
  height: number;
  sill: number;
  leaves: OpeningType['leaves'];
  plan: OpeningType['plan'];
  family: string;
}

/** Janelas de catálogo simples (sem composição) da ficha J1. */
const SIMPLES: Simples[] = [
  { id: 'ot_jg_100x140_madeira', code: 'J-65', name: 'Janela guilhotina 100 x 140 madeira', width: 1.0, height: 1.4, sill: 0.9, leaves: 2, plan: 'hung', family: 'window_hung' },
  { id: 'ot_jg_100x140_aluminio', code: 'J-66', name: 'Janela guilhotina 100 x 140 alumínio', width: 1.0, height: 1.4, sill: 0.9, leaves: 2, plan: 'hung', family: 'window_hung' },
  { id: 'ot_jg_120x150_madeira', code: 'J-67', name: 'Janela guilhotina 120 x 150 madeira', width: 1.2, height: 1.5, sill: 0.9, leaves: 2, plan: 'hung', family: 'window_hung' },
  { id: 'ot_jg_120x150_aluminio', code: 'J-68', name: 'Janela guilhotina 120 x 150 alumínio', width: 1.2, height: 1.5, sill: 0.9, leaves: 2, plan: 'hung', family: 'window_hung' },
  { id: 'ot_jb_60x60_p160', code: 'J-69', name: 'Janela basculante 60 x 60 com peitoril alto', width: 0.6, height: 0.6, sill: 1.6, leaves: 1, plan: 'tilt', family: 'window_tilt' },
  { id: 'ot_jb_80x80_p160', code: 'J-70', name: 'Janela basculante 80 x 80 com peitoril alto', width: 0.8, height: 0.8, sill: 1.6, leaves: 1, plan: 'tilt', family: 'window_tilt' },
  { id: 'ot_jpiso_200x260', code: 'J-71', name: 'Janela fixa piso-teto 200 x 260', width: 2.0, height: 2.6, sill: 0, leaves: 1, plan: 'fixed', family: 'window_fixed' },
  { id: 'ot_jpiso_300x260', code: 'J-72', name: 'Janela fixa piso-teto 300 x 260', width: 3.0, height: 2.6, sill: 0, leaves: 1, plan: 'fixed', family: 'window_fixed' },
  { id: 'ot_jven_120x120', code: 'J-73', name: 'Janela veneziana 120 x 120', width: 1.2, height: 1.2, sill: 1.5, leaves: 1, plan: 'louver', family: 'window_louver' },
  { id: 'ot_jcol_correr2_150x120', code: 'J-74', name: 'Janela colonial de correr 2 folhas 150 x 120', width: 1.5, height: 1.2, sill: 1.1, leaves: 2, plan: 'sliding', family: 'window_sliding' },
  { id: 'ot_jcol_abrir2_120x120', code: 'J-75', name: 'Janela colonial de abrir 2 folhas 120 x 120 prairie', width: 1.2, height: 1.2, sill: 1.1, leaves: 2, plan: 'hinged', family: 'window_hinged' },
];

/** Janelas de composição da ficha J1 (maxim-ar em fita e veneziana + correr). */
const COMPOSICOES: Simples[] = [
  { id: 'ot_jfita2_120x60', code: 'J-76', name: 'Janela maxim-ar em fita 2 folhas 120 x 60', width: 1.2, height: 0.6, sill: 1.5, leaves: 1, plan: 'casement', family: 'window_casement' },
  { id: 'ot_jfita3_180x60', code: 'J-77', name: 'Janela maxim-ar em fita 3 folhas 180 x 60', width: 1.8, height: 0.6, sill: 1.5, leaves: 1, plan: 'casement', family: 'window_casement' },
  { id: 'ot_jfita4_240x60', code: 'J-78', name: 'Janela maxim-ar em fita 4 folhas 240 x 60', width: 2.4, height: 0.6, sill: 1.5, leaves: 1, plan: 'casement', family: 'window_casement' },
  { id: 'ot_jvencorrer_150x120', code: 'J-79', name: 'Janela veneziana + vidro de correr 150 x 120', width: 1.5, height: 1.2, sill: 1.5, leaves: 2, plan: 'sliding', family: 'window_sliding' },
];

/** Janelas com forma da ficha J1. */
interface Forma extends Simples {
  shape: NonNullable<OpeningType['shape']>;
}

const FORMAS: Forma[] = [
  { id: 'ot_joculo_60x60', code: 'J-80', name: 'Janela circular (óculo) 60 x 60', width: 0.6, height: 0.6, sill: 1.1, leaves: 1, plan: 'fixed', family: 'window_fixed', shape: { kind: 'circle', width: 0.6, height: 0.6 } },
  { id: 'ot_joculo_90x90', code: 'J-81', name: 'Janela circular (óculo) 90 x 90', width: 0.9, height: 0.9, sill: 1.1, leaves: 1, plan: 'fixed', family: 'window_fixed', shape: { kind: 'circle', width: 0.9, height: 0.9 } },
  { id: 'ot_jmeialua_120x60', code: 'J-82', name: 'Janela em meia-lua 120 x 60', width: 1.2, height: 0.6, sill: 1.5, leaves: 1, plan: 'fixed', family: 'window_fixed', shape: { kind: 'round', width: 1.2, height: 0.6 } },
  { id: 'ot_jarcop_100x180', code: 'J-83', name: 'Janela em arco pleno 100 x 180', width: 1.0, height: 1.8, sill: 0.9, leaves: 1, plan: 'fixed', family: 'window_fixed', shape: { kind: 'round', width: 1.0, height: 1.8 } },
  { id: 'ot_jogival_80x200', code: 'J-84', name: 'Janela em arco ogival 80 x 200', width: 0.8, height: 2.0, sill: 0.7, leaves: 1, plan: 'fixed', family: 'window_fixed', shape: { kind: 'pointed', width: 0.8, height: 2.0, rise: 0.69 } },
  { id: 'ot_jtrapezio_200x100', code: 'J-85', name: 'Janela em trapézio 200 x 100', width: 2.0, height: 1.0, sill: 1.5, leaves: 1, plan: 'fixed', family: 'window_fixed', shape: { kind: 'trapezoid', width: 2.0, height: 1.0, topWidth: 0.6 } },
  { id: 'ot_jempena_150x120', code: 'J-86', name: 'Janela em empena 150 x 120', width: 1.5, height: 1.2, sill: 1.5, leaves: 1, plan: 'fixed', family: 'window_fixed', shape: { kind: 'gable', width: 1.5, height: 1.2, rise: 0.375 } },
];

const TODAS = [...SIMPLES, ...COMPOSICOES, ...FORMAS];

const confere = (s: Simples): OpeningType => {
  const t = porId(s.id);
  expect(t, s.id).toBeDefined();
  expect(t.id, s.id).toBe(s.id);
  expect(t.code, s.id).toBe(s.code);
  expect(t.name, s.id).toBe(s.name);
  expect(t.kind, s.id).toBe('window');
  expect(t.width, s.id).toBeCloseTo(s.width, 9);
  expect(t.height, s.id).toBeCloseTo(s.height, 9);
  expect(t.sill, s.id).toBeCloseTo(s.sill, 9);
  expect(t.leaves, s.id).toBe(s.leaves);
  expect(t.plan, s.id).toBe(s.plan);
  expect(t.nominalRef, s.id).toBeUndefined();
  expect(openingTypeIssue(t), s.id).toBeNull();
  expect(openingFamilyOf(t)?.id, s.id).toBe(s.family);
  expect(openingLeaves(t), s.id).toContain(s.leaves);
  return t;
};

describe('ficha J1: janelas novas do catálogo', () => {
  it('os 22 ids existem em defaults, na ordem J-65 a J-86, e cada um é válido', () => {
    expect(TODAS).toHaveLength(22);
    expect(TODAS.map((s) => s.code)).toEqual(Array.from({ length: 22 }, (_, i) => `J-${65 + i}`));
    for (const s of TODAS) confere(s);
  });

  it('materiais e opções usam só os campos existentes', () => {
    expect(porId('ot_jg_100x140_madeira').frameMaterialId).toBe('mat_madeira');
    expect(porId('ot_jg_120x150_madeira').frameMaterialId).toBe('mat_madeira');
    for (const id of ['ot_jg_100x140_aluminio', 'ot_jg_120x150_aluminio', 'ot_jpiso_200x260', 'ot_jpiso_300x260']) {
      expect(porId(id).frameMaterialId, id).toBe('mat_aluminio');
    }
    expect(porId('ot_jpiso_200x260').glassMaterialId).toBe('mat_vidro');
    expect(porId('ot_jcol_correr2_150x120').muntinPattern).toEqual({ kind: 'colonial', cols: 3, rows: 2 });
    expect(porId('ot_jcol_abrir2_120x120').muntinPattern).toEqual({ kind: 'prairie', cols: 4, rows: 2 });
  });
});

describe('ficha J1: composições novas', () => {
  it('as 4 composições têm composição gravada, passam em compositionIssue e no vão do tipo', () => {
    for (const s of COMPOSICOES) {
      const t = confere(s);
      expect(t.composition, s.id).toBeDefined();
      expect(compositionIssue(t.composition!), s.id).toBeNull();
      const span = compositionSpan(t.composition!);
      expect(span.width, s.id).toBeCloseTo(s.width, 9);
      expect(span.height, s.id).toBeCloseTo(s.height, 9);
      expect(resolveLayout(t.composition!, undefined, 'window').cells.length, s.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('a fita tem 2, 3 e 4 módulos de maxim-ar (1 folha cada)', () => {
    for (const [id, modulos] of [['ot_jfita2_120x60', 2], ['ot_jfita3_180x60', 3], ['ot_jfita4_240x60', 4]] as const) {
      const cells = resolveLayout(porId(id).composition!, undefined, 'window').cells;
      expect(cells.filter((c) => c.content.kind === 'leaf' && c.content.family === 'window_casement'), id).toHaveLength(modulos);
    }
  });

  it('a veneziana + correr tem 2 folhas de veneziana e 2 de correr', () => {
    const cells = resolveLayout(porId('ot_jvencorrer_150x120').composition!, undefined, 'window').cells;
    const louver = cells.filter((c) => c.content.kind === 'leaf' && c.content.family === 'window_louver');
    const correr = cells.filter((c) => c.content.kind === 'leaf' && c.content.family === 'window_sliding');
    expect(louver).toHaveLength(2);
    expect(correr).toHaveLength(1);
    expect(correr[0]!.content).toMatchObject({ kind: 'leaf', leaves: 2 });
  });
});

describe('ficha J1: formas novas', () => {
  it('as 7 formas passam na validação de openingShape e têm contorno', () => {
    for (const s of FORMAS) {
      const t = confere(s);
      expect(t.shape, s.id).toEqual(s.shape);
      expect(validateOpeningShape(s.shape), s.id).toEqual([]);
      expect(openingShapeProblems(t), s.id).toEqual([]);
      const forma = openingShapeOf(t)!;
      expect(forma.width, s.id).toBeCloseTo(s.width, 9);
      expect(forma.height, s.id).toBeCloseTo(s.height, 9);
      expect(outline(forma).length, s.id).toBeGreaterThanOrEqual(4);
      expect(t.description, s.id).toMatch(/^Dimensão ilustrativa\./);
    }
  });

  it('meia-lua tem altura igual à metade da largura e o trapézio tem topo de 60', () => {
    expect(porId('ot_jmeialua_120x60').shape).toEqual({ kind: 'round', width: 1.2, height: 0.6 });
    expect(porId('ot_jtrapezio_200x100').shape).toEqual({ kind: 'trapezoid', width: 2.0, height: 1.0, topWidth: 0.6 });
  });
});

describe('ficha J1: nomes nos 7 idiomas', () => {
  it('traduz em inglês e espanhol sem sobra de português nos nomes novos', () => {
    expect(openingName('Janela maxim-ar em fita 2 folhas 120 x 60', 'en')).toBe('Ribbon Awning Window 2 Leaves 120 x 60');
    expect(openingName('Janela maxim-ar em fita 2 folhas 120 x 60', 'es')).toBe('Ventana proyectante en banda 2 hojas 120 x 60');
    expect(openingName('Janela guilhotina 100 x 140 madeira', 'en')).toBe('Double-Hung Window 100 x 140 Wood');
    expect(openingName('Janela basculante 60 x 60 com peitoril alto', 'en')).toBe('Tilt Window 60 x 60 with High Sill');
    expect(openingName('Janela fixa piso-teto 200 x 260', 'en')).toBe('Fixed Window floor-to-ceiling 200 x 260');
    expect(openingName('Janela veneziana + vidro de correr 150 x 120', 'en')).toBe('Louvered Window + Sliding Glass 150 x 120');
    expect(openingName('Janela colonial de abrir 2 folhas 120 x 120 prairie', 'en')).toBe('Colonial Casement Window 2 Leaves 120 x 120 Prairie');
    expect(openingName('Janela em meia-lua 120 x 60', 'en')).toBe('Half-Moon Window 120 x 60');
    expect(openingName('Janela em trapézio 200 x 100', 'en')).toBe('Trapezoid Window 200 x 100');
    for (const s of TODAS) expect(openingName(s.name, 'es'), s.id).not.toBe(s.name);
  });
});
