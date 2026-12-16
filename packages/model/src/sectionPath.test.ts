import { describe, expect, it } from 'vitest';
import {
  insertSectionJog,
  insertSectionStep,
  insertSectionVertex,
  removeSectionVertex,
  sectionJogsOf,
  simplifySectionVertices,
  updateSectionJog,
} from './index.ts';

const A = { x: 1, y: 2 };
const B = { x: 5, y: 2 };

describe('degrau da linha de corte/elevação', () => {
  it('a alça em 1/4 desloca o lado da ponta a com dois vértices novos', () => {
    const r = insertSectionStep(A, B, [], 0, { x: 2, y: 3.5 }, 0.25)!;
    expect(r.movedA).toBe(true);
    expect(r.movedB).toBe(false);
    expect(r.a).toEqual({ x: 1, y: 3.5 });
    expect(r.b).toEqual({ x: 5, y: 2 });
    expect(r.vertices).toEqual([{ x: 2, y: 3.5 }, { x: 2, y: 2 }]);
  });

  it('a alça em 3/4 desloca o lado da ponta b com dois vértices novos', () => {
    const r = insertSectionStep(A, B, [], 0, { x: 4, y: 3.5 }, 0.75)!;
    expect(r.movedA).toBe(false);
    expect(r.movedB).toBe(true);
    expect(r.a).toEqual({ x: 1, y: 2 });
    expect(r.b).toEqual({ x: 5, y: 3.5 });
    expect(r.vertices).toEqual([{ x: 4, y: 2 }, { x: 4, y: 3.5 }]);
  });

  it('em trecho interno desloca o lado até o lado do vértice correspondente', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    const vertices = [{ x: 4, y: 1 }, { x: 6, y: 1 }];
    const r = insertSectionStep(a, b, vertices, 1, { x: 4.5, y: 2.5 }, 0.25)!;
    expect(r.movedA).toBe(true);
    expect(r.a).toEqual({ x: 0, y: 1.5 });
    expect(r.vertices).toEqual([
      { x: 4, y: 2.5 },
      { x: 4.5, y: 2.5 },
      { x: 4.5, y: 1 },
      { x: 6, y: 1 },
    ]);
    expect(r.b).toEqual(b);
  });

  it('insertSectionJog passa a devolver só os dois vértices do degrau, não um U de quatro', () => {
    const vertices = insertSectionJog(A, B, [], 0, { x: 2, y: 3.5 })!;
    expect(vertices).toHaveLength(2);
    expect(vertices).toEqual([{ x: 2, y: 3.5 }, { x: 2, y: 2 }]);
  });

  it('um U antigo continua reconhecido e editável', () => {
    const vertices = [
      { x: 1.5, y: 2 },
      { x: 1.5, y: 3.5 },
      { x: 2.5, y: 3.5 },
      { x: 2.5, y: 2 },
    ];
    const jogs = sectionJogsOf(A, B, vertices);
    expect(jogs).toHaveLength(1);
    expect(jogs[0]!.center).toEqual({ x: 2, y: 3.5 });
    const moved = updateSectionJog(A, B, vertices, 0, { x: 2, y: 5 })!;
    expect(moved[1]).toEqual({ x: 1.5, y: 5 });
    expect(moved[2]).toEqual({ x: 2.5, y: 5 });
    expect(updateSectionJog(A, B, vertices, 0, { x: 2, y: 2 })).toEqual([]);
  });
});

describe('simplificação e edição de vértices da linha de corte/elevação', () => {
  it('remove vértices repetidos (< SECTION_MIN_LENGTH) e colineares que não fazem curva', () => {
    expect(simplifySectionVertices({ x: 0, y: 0 }, { x: 10, y: 0 }, [{ x: 3, y: 0 }, { x: 6, y: 0 }])).toEqual([]);
    expect(
      simplifySectionVertices({ x: 0, y: 0 }, { x: 10, y: 0 }, [
        { x: 2, y: 0 },
        { x: 2, y: 0.0005 },
        { x: 2, y: 2 },
      ]),
    ).toEqual([{ x: 2, y: 0 }, { x: 2, y: 2 }]);
    const cantos = [{ x: 2, y: 0 }, { x: 2, y: 2 }];
    expect(simplifySectionVertices({ x: 0, y: 0 }, { x: 4, y: 3 }, cantos)).toEqual(cantos);
  });

  it('removeSectionVertex tira o vértice pedido sem mutar a lista e recusa índice inválido', () => {
    const vertices = [{ x: 2, y: 1 }, { x: 3, y: 2 }, { x: 4, y: 1 }];
    const out = removeSectionVertex(vertices, 1)!;
    expect(out).toEqual([{ x: 2, y: 1 }, { x: 4, y: 1 }]);
    expect(vertices).toHaveLength(3);
    expect(removeSectionVertex(vertices, -1)).toBeNull();
    expect(removeSectionVertex(vertices, 3)).toBeNull();
  });

  it('insertSectionVertex projeta o ponto no trecho e insere sem mudar o desenho', () => {
    const out = insertSectionVertex({ x: 0, y: 0 }, { x: 10, y: 0 }, undefined, 0, { x: 4, y: 3 })!;
    expect(out).toEqual([{ x: 4, y: 0 }]);
    const vertices = [{ x: 2, y: 1 }, { x: 4, y: 1 }];
    const inserted = insertSectionVertex({ x: 0, y: 0 }, { x: 6, y: 2 }, vertices, 1, { x: 3, y: 5 })!;
    expect(inserted).toEqual([{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }]);
    expect(vertices).toHaveLength(2);
    // Sobre a ponta (a menos de SECTION_MIN_LENGTH) não cria vértice repetido.
    expect(insertSectionVertex({ x: 0, y: 0 }, { x: 10, y: 0 }, undefined, 0, { x: 0.0005, y: 0 })).toBeNull();
    expect(insertSectionVertex({ x: 0, y: 0 }, { x: 10, y: 0 }, undefined, 2, { x: 4, y: 0 })).toBeNull();
  });
});
