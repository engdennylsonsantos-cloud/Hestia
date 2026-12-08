import { describe, expect, it } from 'vitest';
import { createEmptyProject } from '../../defaults.ts';
import type { Component, Project } from '../../types.ts';
import { BIBLIOTECA_BASE, BIBLIOTECA_MEP } from './index.ts';
import { LEGENDA_ELETRICA, legendaDoProjeto, legendaEletricaTexto } from './legendaEletrica.ts';

/*
 * Ficha M57: legenda fixa dos símbolos elétricos e legenda do projeto pelas famílias realmente usadas nos componentes. Nenhum
 * símbolo se repete e todos os ids existem na biblioteca.
 */

/** Componente mínimo com a família pedida, para a legenda do projeto. */
function componente(p: Project, id: string, familyId: string): Component {
  return { id, kind: 'component', familyId, typeId: null, levelId: p.levels[0]!.id, order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id };
}

describe('legenda elétrica (M57)', () => {
  it('tem 14 itens, ids únicos e existentes na biblioteca, e símbolos únicos', () => {
    expect(LEGENDA_ELETRICA).toHaveLength(14);
    const ids = LEGENDA_ELETRICA.map((i) => i.familiaId);
    expect(new Set(ids).size).toBe(ids.length);
    const simbolos = LEGENDA_ELETRICA.map((i) => i.simbolo);
    expect(new Set(simbolos).size).toBe(simbolos.length);
    const naBiblioteca = new Set([...BIBLIOTECA_MEP, ...BIBLIOTECA_BASE].map((f) => f.id));
    for (const id of ids) expect(naBiblioteca.has(id), id).toBe(true);
  });

  it('projeto vazio não tem legenda', () => {
    expect(legendaDoProjeto(createEmptyProject('legenda'))).toEqual([]);
  });

  it('com uma tomada e um quadro devolve 2 itens na ordem da lista', () => {
    const p = createEmptyProject('legenda');
    const q = componente(p, 'qd1', 'fam_quadro_distribuicao_eletrico');
    const t = componente(p, 'tomada1', 'fam_tomada_2p_t');
    p.elements[q.id] = q;
    p.elements[t.id] = t;
    expect(legendaDoProjeto(p).map((i) => i.familiaId)).toEqual(['fam_tomada_2p_t', 'fam_quadro_distribuicao_eletrico']);
  });

  it('texto da legenda: uma linha "<símbolo> - <rótulo>", vazio sem itens', () => {
    const itens = LEGENDA_ELETRICA.filter((i) => i.familiaId === 'fam_tomada_2p_t' || i.familiaId === 'fam_quadro_distribuicao_eletrico');
    expect(legendaEletricaTexto(itens)).toBe('TOM - Tomada\nQD - Quadro de distribuição');
    expect(legendaEletricaTexto([])).toBe('');
  });
});
