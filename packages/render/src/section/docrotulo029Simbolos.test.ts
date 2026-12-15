import { describe, expect, it } from 'vitest';
import { computeSection } from '@hestia/engine';
import {
  ProjectStore,
  applyCommand as aplicar,
  createEmptyProject,
  FAMILIA_ARMARIO,
  type Component,
  type Corpo,
  type Familia,
  type Project,
  type Simbolo2D,
} from '@hestia/model';
import { LIGHT, type FillOp, type StrokeOp } from '../plan/types.ts';
import { buildSectionDrawList } from './build.ts';

const linha = (id: string, plano: 'xz' | 'yz'): Simbolo2D => ({
  id,
  nome: id,
  vistas: ['corte', 'elevacao'],
  plano,
  primitivos: [{ tipo: 'linha', de: ['0', '100'], ate: ['500', '100'] }],
});

const cilindro = (): Corpo => ({
  id: 'cil',
  nome: 'Cilindro',
  papel: 'tubo',
  forma: { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: '100' }, comprimento: '600' },
  quadro: { origem: ['0', '0', '0'], rotacao: ['0', '0', '0'] },
});

function cena(simbolos: Simbolo2D[], inst: Partial<Pick<Component, 'x' | 'y' | 'rotation' | 'mirrored'>> = {}, corpos?: Corpo[], disciplina?: Familia['disciplina']): Project {
  const p = createEmptyProject('t');
  const familia: Familia = {
    ...structuredClone(FAMILIA_ARMARIO),
    id: 'fam_doc_029',
    nome: 'Peça de teste',
    ...(disciplina ? { disciplina } : {}),
    simbolos,
    ...(corpos ? { corpos } : {}),
  };
  aplicar(p, { type: 'upsertFamily', family: familia });
  p.elements.c1 = {
    id: 'c1', kind: 'component', familyId: familia.id, typeId: 'A80', levelId: p.levels[0]!.id, order: 1,
    x: inst.x ?? 1, y: inst.y ?? 2, z: 0, rotation: inst.rotation ?? 0, mirrored: inst.mirrored ?? false, mark: 'c1',
  };
  return p;
}

const desenho = (p: Project, line: { a: { x: number; y: number }; b: { x: number; y: number }; depth: number }, extra: { hidden?: ReadonlySet<string> } = {}) =>
  buildSectionDrawList({
    project: p,
    section: computeSection(p, line),
    viewport: { cx: 1.5, cy: 0.4, zoom: 100, width: 800, height: 600 },
    theme: LIGHT,
    dark: false,
    showGrid: false,
    ...(extra.hidden ? { hidden: extra.hidden } : {}),
  });

const comPontos = (strokes: StrokeOp[], a: number[], b: number[]): StrokeOp[] =>
  strokes.filter((s) => s.pts.length === 2 && Math.abs(s.pts[0]!.x - a[0]!) < 1e-4 && Math.abs(s.pts[0]!.y - a[1]!) < 1e-4 && Math.abs(s.pts[1]!.x - b[0]!) < 1e-4 && Math.abs(s.pts[1]!.y - b[1]!) < 1e-4);

const caixa = (f: FillOp): number[] => {
  const pts = f.polygons.flat(2);
  return [Math.min(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.y))].map((n) => Math.round(n * 1e3) / 1e3);
};

describe('D-3: símbolos 2D de peças giradas no corte/elevação', () => {
  it('rotação de 90° troca o plano local do símbolo: xz local vira yz da vista (t gira junto com a peça)', () => {
    const p = cena([linha('sxz', 'xz')], { x: 1, y: 2, rotation: Math.PI / 2 });
    // Linha ao longo de Y (plano da vista yz): o símbolo xz local, girado 90°, fica nesse plano.
    // (u, 0, v) local → mundo (1, 2+u, v) → t = 2+u (0,1 m de altura): de (2; 0,1) a (2,5; 0,1).
    const d = desenho(p, { a: { x: 1.2, y: 0 }, b: { x: 1.2, y: 3 }, depth: 2 });
    expect(comPontos(d.strokes, [2, 0.1], [2.5, 0.1])).toHaveLength(1);
  });

  it('o mesmo símbolo xz girado 90° não sai no corte paralelo a X (plano da vista xz)', () => {
    const p = cena([linha('sxz', 'xz')], { x: 1, y: 2, rotation: Math.PI / 2 });
    const d = desenho(p, { a: { x: 0, y: 2 }, b: { x: 3, y: 2 }, depth: 2 });
    expect(comPontos(d.strokes, [1, 0.1], [1, 0.1])).toHaveLength(0);
  });

  it('símbolo yz local girado 90° aparece na vista X corretamente posicionado (u local corre no -t)', () => {
    const p = cena([linha('syz', 'yz')], { x: 1, y: 2, rotation: Math.PI / 2 });
    // (0, u, v) local → mundo (1-u, 2, v); linha em y = 2 ao longo de +X → t = 1-u: de (1; 0,1) a (0,5; 0,1).
    const d = desenho(p, { a: { x: 0, y: 2 }, b: { x: 3, y: 2 }, depth: 2 });
    expect(comPontos(d.strokes, [1, 0.1], [0.5, 0.1])).toHaveLength(1);
  });
});

describe('D-3: ocultar a categoria vale para símbolos e corpos 3D projetados', () => {
  const elev = { a: { x: 0, y: -2 }, b: { x: 4, y: -2 }, depth: 8 };

  const modelo = (d: ReturnType<typeof desenho>): FillOp[] => d.fills.filter((f) => !f.simbolo);

  it('a família hidrossanitária (categoria plumbingFixture) tem símbolo e corpo; ocultar plumbingFixture tira os dois', () => {
    const base = cena([linha('sxz', 'xz')], {}, [cilindro()], 'hidrossanitario');
    const normal = desenho(base, elev);
    expect(modelo(normal).length).toBeGreaterThan(0);
    expect(comPontos(normal.strokes, [1, 0.1], [1.5, 0.1])).toHaveLength(1);
    const s = new ProjectStore(base);
    s.exec({ type: 'setSectionGraphics', patch: { overrides: { plumbingFixture: { visible: false } } } });
    const oculto = desenho(s.project, elev);
    expect(modelo(oculto)).toHaveLength(0);
    expect(comPontos(oculto.strokes, [1, 0.1], [1.5, 0.1])).toHaveLength(0);
  });

  it('ocultar a categoria "component" não esconde a louça (plumbingFixture) nem o corpo nem o símbolo', () => {
    const base = cena([linha('sxz', 'xz')], {}, [cilindro()], 'hidrossanitario');
    const s = new ProjectStore(base);
    s.exec({ type: 'setSectionGraphics', patch: { overrides: { component: { visible: false } } } });
    const d = desenho(s.project, elev);
    expect(modelo(d).length).toBeGreaterThan(0);
    expect(comPontos(d.strokes, [1, 0.1], [1.5, 0.1])).toHaveLength(1);
  });

  it('ocultar o elemento (Hide in View) tira símbolo e corpo juntos', () => {
    const base = cena([linha('sxz', 'xz')], {}, [cilindro()], 'hidrossanitario');
    const d = desenho(base, elev, { hidden: new Set(['c1']) });
    expect(modelo(d)).toHaveLength(0);
    expect(comPontos(d.strokes, [1, 0.1], [1.5, 0.1])).toHaveLength(0);
  });

  it('o corpo projetado da categoria componente some quando a categoria componente é oculta', () => {
    const base = cena([], {}, [cilindro()], 'arquitetura');
    const normal = desenho(base, elev);
    expect(modelo(normal).length).toBeGreaterThan(0);
    expect(modelo(normal).some((f) => caixa(f).join() === '0.95,0,1.05,0.6')).toBe(true);
    const s = new ProjectStore(base);
    s.exec({ type: 'setSectionGraphics', patch: { overrides: { component: { visible: false } } } });
    expect(modelo(desenho(s.project, elev))).toHaveLength(0);
  });
});
