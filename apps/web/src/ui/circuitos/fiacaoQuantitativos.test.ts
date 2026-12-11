import { createEmptyProject, familiaDaBiblioteca, ProjectStore, type Component, type Familia } from '@hestia/model';
import { quantitativosEletricosDoProjeto } from '@hestia/engine';
import { describe, expect, it } from 'vitest';
import { ajustarFiacao } from './fiacaoAcoes.ts';
import { csvQuantitativoEletrico, linhasQuantitativoEletrico } from './quantitativosEletricosTexto.ts';

/* Cabos nos quantitativos elétricos (metros por seção e cor, com sobra configurável) e a edição dos ajustes da fiação. */

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_eletroduto_rigido', 'fam_caixa_octogonal', 'fam_luz_plafon'];
const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});

function loja(): ProjectStore {
  const p = createEmptyProject('q');
  const els = [comp('qd', IDS[0]!), comp('t1', IDS[1]!, { typeId: 'dn20', values: { L: 4000 } }), comp('cx', IDS[2]!), comp('lamp', IDS[3]!, { caixaId: 'cx' })];
  els[0]!.ligacoes = { a: { componenteId: 't1', ligacaoId: 'a' } };
  els[1]!.ligacoes = { a: { componenteId: 'qd', ligacaoId: 'a' }, b: { componenteId: 'cx', ligacaoId: 'a' } };
  els[2]!.ligacoes = { a: { componenteId: 't1', ligacaoId: 'b' } };
  p.componentFamilies = Object.fromEntries(IDS.map((id) => [id, structuredClone(familiaDaBiblioteca(id) as Familia)]));
  p.elements = Object.fromEntries(els.map((e) => [e.id, e]));
  p.circuitosEletricos = { C1: { id: 'C1', nome: 'C1', tipo: 'iluminacao', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'lamp', potenciaVA: 100 }] } };
  return new ProjectStore(p);
}

describe('cabos nos quantitativos', () => {
  it('projeto e circuito listam cabo por seção e cor; a medida inclui a sobra', () => {
    const q = quantitativosEletricosDoProjeto(loja().project);
    expect(q.cabos?.map((c) => c.corNome).sort()).toEqual(['azul', 'preto', 'verde']);
    expect(q.circuitos[0]!.cabos).toHaveLength(3);
    const preto = q.cabos!.find((c) => c.corNome === 'preto')!;
    expect(preto.comprimentoM).toBeCloseTo(4, 3);
    expect(preto.comprimentoComSobraM).toBeGreaterThan(preto.comprimentoM);
  });

  it('as linhas e o CSV trazem o grupo Cabo com os metros a comprar', () => {
    const linhas = linhasQuantitativoEletrico(quantitativosEletricosDoProjeto(loja().project));
    const cabos = linhas.filter((l) => l.grupo === 'Cabo' && l.escopo === 'Projeto');
    expect(cabos.map((l) => l.item).sort()).toEqual(['1,5 mm² azul', '1,5 mm² preto', '1,5 mm² verde']);
    expect(cabos.every((l) => l.unidade === 'm' && l.quantidade === 1)).toBe(true);
    expect(csvQuantitativoEletrico(linhas)).toContain('Cabo;1,5 mm² preto');
  });

  it('sem circuito não há chave de cabos (resultado dos projetos antigos não muda)', () => {
    const q = quantitativosEletricosDoProjeto(createEmptyProject('v'));
    expect('cabos' in q).toBe(false);
  });

  it('a sobra configurada muda os metros a comprar', () => {
    const s = loja();
    ajustarFiacao(s, { sobraPct: 0, sobraPorCaixaM: 0 });
    const preto = quantitativosEletricosDoProjeto(s.project).cabos!.find((c) => c.corNome === 'preto')!;
    expect(preto.comprimentoComSobraM).toBeCloseTo(4, 3);
  });
});

describe('ajustes da fiação', () => {
  it('valor igual ao padrão não é gravado; mudar e voltar desfaz em um passo cada', () => {
    const s = loja();
    ajustarFiacao(s, { sobraPct: 10 });
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
    ajustarFiacao(s, { ocupacaoMaxPct: 30, marcasNaPlanta: false });
    expect(s.project.dimensionamentoEletrico?.fiacao).toEqual({ ocupacaoMaxPct: 30, marcasNaPlanta: false });
    ajustarFiacao(s, { marcasNaPlanta: true });
    expect(s.project.dimensionamentoEletrico?.fiacao).toEqual({ ocupacaoMaxPct: 30 });
    s.undo();
    expect(s.project.dimensionamentoEletrico?.fiacao?.marcasNaPlanta).toBe(false);
    ajustarFiacao(s, { ocupacaoMaxPct: 40 });
    ajustarFiacao(s, { marcasNaPlanta: true });
    expect(s.project.dimensionamentoEletrico).toBeUndefined();
  });
});
