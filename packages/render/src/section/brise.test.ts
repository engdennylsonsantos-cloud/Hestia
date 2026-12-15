import { describe, expect, it } from 'vitest';
import { computeSection } from '@hestia/engine';
import { createEmptyProject, makeBrise, type Project } from '@hestia/model';
import { LIGHT } from '../plan/types.ts';
import { buildSectionDrawList } from './build.ts';
import { sectionItems } from './pick.ts';

function projeto(): Project {
  const p = createEmptyProject('Teste');
  p.elements.b1 = {
    ...makeBrise({ id: 'b1', levelId: 'lv_0', typeId: 'brise_ripado_vertical', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, mark: 'BR-01' }),
    order: 1,
  };
  return p;
}

const secao = (p: Project) => computeSection(p, { a: { x: 0, y: 0.15 }, b: { x: 4, y: 0.15 }, depth: 1 }, ['lv_0']);

describe('brise no desenho do corte e da elevação', () => {
  it('o corte do brise entra na lista de desenho com preenchimento e traço e a origem aponta para o brise', () => {
    const p = projeto();
    const s = secao(p);
    const draw = buildSectionDrawList({ project: p, section: s, viewport: { cx: 2, cy: 1.4, zoom: 100, width: 800, height: 600 }, theme: LIGHT, dark: false, showGrid: false } as never);
    expect(draw.fills.filter((f) => !f.simbolo).length).toBeGreaterThan(0);
    expect(draw.strokes.length).toBeGreaterThan(0);
    const itens = sectionItems(s, undefined, p);
    expect(itens.some((i) => i.owners.some((o) => o.id === 'b1' && o.kind === 'brise'))).toBe(true);
  });

  it('brise oculto na vista não sai no corte nem no picking', () => {
    const p = projeto();
    const s = secao(p);
    const draw = buildSectionDrawList({ project: p, section: s, viewport: { cx: 2, cy: 1.4, zoom: 100, width: 800, height: 600 }, theme: LIGHT, dark: false, showGrid: false, hidden: new Set(['b1']) } as never);
    expect(draw.fills.filter((f) => !f.simbolo)).toHaveLength(0);
    expect(sectionItems(s, new Set(['b1']), p).some((i) => i.owners.some((o) => o.id === 'b1'))).toBe(false);
  });
});
