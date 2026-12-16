import { createEmptyProject, familiaDaBiblioteca, type Component, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { marcasDeCondutoresNaPlanta, PASSO_MM, TRACO_MM } from './planFiacao.ts';
import { componentsPlanOps } from './planComponents.ts';
import type { PlanTheme } from './types.ts';

/* Marcas de condutores no eletroduto, na planta: um traço por condutor, em mm de papel pela escala, só com fiação e visível. */

const tema = { bg: '#ffffff', ink: '#111111', inkSoft: '#555555' } as unknown as PlanTheme;
const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});

function cena(extra: Partial<Project> = {}, comprimentoMm = 3000): Project {
  const els: Component[] = [
    comp('qd', 'fam_quadro_distribuicao_eletrico', { x: -0.5 }),
    comp('t1', 'fam_eletroduto_rigido', { typeId: 'dn20', values: { L: comprimentoMm }, inclinacao: [Math.PI / 2, 0] }),
    comp('cx', 'fam_caixa_octogonal', { x: comprimentoMm / 1000 }),
    comp('lamp', 'fam_luz_plafon', { x: comprimentoMm / 1000, caixaId: 'cx' }),
  ];
  const lig = (a: Component, la: string, b: Component, lb: string): void => {
    a.ligacoes = { ...(a.ligacoes ?? {}), [la]: { componenteId: b.id, ligacaoId: lb } };
    b.ligacoes = { ...(b.ligacoes ?? {}), [lb]: { componenteId: a.id, ligacaoId: la } };
  };
  lig(els[0]!, 'a', els[1]!, 'a');
  lig(els[1]!, 'b', els[2]!, 'a');
  return {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(['fam_quadro_distribuicao_eletrico', 'fam_eletroduto_rigido', 'fam_caixa_octogonal', 'fam_luz_plafon'].map((id) => [id, structuredClone(familiaDaBiblioteca(id)!)])),
    elements: Object.fromEntries(els.map((e) => [e.id, e])),
    circuitosEletricos: { C1: { id: 'C1', nome: 'C1', tipo: 'iluminacao', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'lamp', potenciaVA: 100 }] } },
    ...extra,
  };
}

describe('marcas de condutores na planta', () => {
  it('um traço por condutor (fase, neutro e terra) agrupados no meio do trecho, na cor do condutor', () => {
    const marcas = marcasDeCondutoresNaPlanta(cena(), 'lv_0', undefined, 100, tema);
    const tracos = marcas.filter((m) => m.pts.length === 2 && !m.closed);
    // fase: 1 traço; neutro: traço + pé; terra: traço + cruz.
    expect(tracos).toHaveLength(5);
    expect(marcas.every((m) => m.role === 'condutor')).toBe(true);
    expect(marcas.map((m) => m.color)).toContain('#1c7ed6');
    expect(marcas.map((m) => m.color)).toContain('#2f9e44');
    expect(marcas.find((m) => m.color === '#111111')).toBeDefined();
  });

  it('o tamanho segue a escala: o traço mede 3 mm de papel (0,3 m a 1:100 e 0,6 m a 1:200)', () => {
    const tamanho = (escala: number): number => {
      const [fase] = marcasDeCondutoresNaPlanta(cena(), 'lv_0', undefined, escala, tema).filter((m) => m.color === '#111111');
      return Math.hypot(fase!.pts[1]!.x - fase!.pts[0]!.x, fase!.pts[1]!.y - fase!.pts[0]!.y);
    };
    expect(tamanho(100)).toBeCloseTo((TRACO_MM * 100) / 1000, 6);
    expect(tamanho(200)).toBeCloseTo((TRACO_MM * 200) / 1000, 6);
    expect(PASSO_MM).toBeGreaterThan(0);
  });

  it('trecho curto demais para o grupo, peça oculta, outro pavimento e marcas desligadas: nada', () => {
    expect(marcasDeCondutoresNaPlanta(cena({}, 400), 'lv_0', undefined, 100, tema)).toEqual([]);
    expect(marcasDeCondutoresNaPlanta(cena(), 'lv_0', new Set(['t1']), 100, tema)).toEqual([]);
    expect(marcasDeCondutoresNaPlanta(cena(), 'lv_1', undefined, 100, tema)).toEqual([]);
    expect(marcasDeCondutoresNaPlanta(cena({ dimensionamentoEletrico: { fiacao: { marcasNaPlanta: false } } }), 'lv_0', undefined, 100, tema)).toEqual([]);
  });

  it('projeto sem circuitos não gera marca e a planta de componentes inclui as marcas quando há escala', () => {
    expect(marcasDeCondutoresNaPlanta(createEmptyProject('v'), 'lv_0', undefined, 100, tema)).toEqual([]);
    const com = componentsPlanOps(cena(), 'lv_0', tema, undefined, false, 'medium', false, { escala: 100 });
    const sem = componentsPlanOps(cena(), 'lv_0', tema, undefined, false, 'medium', false, {});
    expect(com.strokes.filter((s) => s.role === 'condutor').length).toBeGreaterThan(0);
    expect(sem.strokes.filter((s) => s.role === 'condutor')).toHaveLength(0);
  });
});
