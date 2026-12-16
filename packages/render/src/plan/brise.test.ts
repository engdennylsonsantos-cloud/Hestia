import { describe, expect, it } from 'vitest';
import { resolveLevel } from '@hestia/engine';
import { createEmptyProject, makeBrise, type Brise, type Project } from '@hestia/model';
import { buildPlanGeometry, type PlanInput } from './build.ts';
import { briseOps, briseSelectionOps } from './brise.ts';
import { defaultPaint } from './style.ts';
import { LIGHT } from './types.ts';

/* Planta do brise: corte das ripas e montantes no plano de corte, projeção das peças fora dele e rótulo da marca. */

const base = makeBrise({ id: 'b1', levelId: 'lv_0', typeId: 'brise_ripado_vertical', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, mark: 'BR-01' });

const projeto = (brise: Partial<Omit<Brise, 'order'>> = {}, tipo?: (p: Project) => void): Project => {
  const p = createEmptyProject('Teste');
  tipo?.(p);
  p.elements.b1 = { ...base, ...brise, order: 1 };
  return p;
};

const ops = (p: Project, cutZ = 1.2, hidden?: ReadonlySet<string>, paint = defaultPaint('brise', 1)) => briseOps(p, 'lv_0', hidden, LIGHT, false, paint, cutZ, 100);

describe('desenho de planta do brise', () => {
  it('ripado vertical: no plano de corte z = 1,2 saem as 40 ripas e os 4 montantes preenchidos, com o eixo tracejado', () => {
    const o = ops(projeto());
    expect(o.fills).toHaveLength(44);
    expect(o.fills.filter((f) => f.color === '#a9794a')).toHaveLength(40);
    expect(o.fills.filter((f) => f.color === '#7b8189')).toHaveLength(4);
    expect(o.strokes).toHaveLength(45);
    expect(o.strokes.filter((s) => s.closed)).toHaveLength(44);
    expect(o.strokes.at(-1)).toMatchObject({ closed: false });
    expect(o.strokes.at(-1)!.pts).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }]);
    expect(o.labels).toHaveLength(1);
    expect(o.labels[0]).toMatchObject({ text: 'BR-01', center: true });
    expect(o.labels[0]!.at.x).toBeCloseTo(2, 12);
    expect(o.labels[0]!.at.y).toBeCloseTo(0.15, 12);
  });

  it('ripado horizontal sem estrutura: só a ripa que cruza o plano de corte é preenchida; as demais saem tracejadas', () => {
    const p = projeto({ typeId: 'brise_ripado_horizontal' }, (pr) => {
      pr.tiposBrise!['brise_ripado_horizontal'] = { ...pr.tiposBrise!['brise_ripado_horizontal']!, estrutura: null };
    });
    const emRipa = ops(p, 1.15);
    expect(emRipa.fills).toHaveLength(1);
    expect(emRipa.strokes).toHaveLength(29); // 28 ripas + eixo
    expect(emRipa.strokes.filter((s) => s.closed)).toHaveLength(28);
    const naFolga = ops(p, 1.2);
    expect(naFolga.fills).toHaveLength(0);
    expect(naFolga.strokes).toHaveLength(29);
    expect(naFolga.strokes.filter((s) => s.closed && s.dash !== undefined)).toHaveLength(28);
  });

  it('categoria oculta, elemento oculto ou outro nível não desenham', () => {
    const p = projeto();
    expect(ops(p, 1.2, undefined, { ...defaultPaint('brise', 1), visible: false })).toEqual({ fills: [], strokes: [], labels: [] });
    expect(ops(p, 1.2, new Set(['b1']))).toEqual({ fills: [], strokes: [], labels: [] });
    expect(briseOps(p, 'lv_1', undefined, LIGHT, false, defaultPaint('brise', 1), 1.2, 100)).toEqual({ fills: [], strokes: [], labels: [] });
  });

  it('seleção realça as peças e o eixo; brise oculto não realça', () => {
    const p = projeto();
    const sel = briseSelectionOps(p, 'lv_0', ['b1'], null, LIGHT);
    expect(sel).toHaveLength(45);
    expect(sel.every((s) => s.color === LIGHT.select)).toBe(true);
    expect(briseSelectionOps(p, 'lv_0', ['b1'], null, LIGHT, new Set(['b1']))).toEqual([]);
  });
});


function entrada(p: Project, hidden?: ReadonlySet<string>): PlanInput {
  return {
    project: p,
    levelId: 'lv_0',
    resolved: resolveLevel(p, 'lv_0', new Map()),
    below: null,
    viewport: { cx: 2, cy: 1, zoom: 100, width: 800, height: 600 },
    theme: LIGHT,
    dark: false,
    selection: [],
    hover: null,
    preview: [],
    inference: null,
    showGrid: false,
    hidden,
  };
}

describe('brise na geometria integrada da planta', () => {
  it('buildPlanGeometry traz o preenchimento das ripas e some com o elemento oculto', () => {
    const p = projeto();
    const visivel = buildPlanGeometry(entrada(p));
    expect(visivel.fills.filter((f) => f.color === '#a9794a')).toHaveLength(40);
    const oculto = buildPlanGeometry(entrada(p, new Set(['b1'])));
    expect(oculto.fills.filter((f) => f.color === '#a9794a')).toHaveLength(0);
  });
});
