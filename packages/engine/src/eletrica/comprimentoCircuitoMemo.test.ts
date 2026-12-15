import { createEmptyProject, FAMILIA_ARMARIO, ProjectStore, type CircuitoEletrico, type Component, type Familia, type Ligacao, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { caminhosDoQuadro, comprimentoDaPeca, comprimentoDoCircuito, vizinhosDaRede } from './comprimentoCircuito.ts';

/*
 * Memoização do comprimento do circuito pela rede: o projeto é imutável por versão (Immer no ProjectStore), então
 * vizinhança, comprimento de cada peça e caminhos por quadro são calculados uma vez por projeto e reaproveitados por
 * todos os circuitos. A tabela de valores é literal (3 + 2 = 5 m; 3 + 1 = 4 m).
 */

const eletroduto = (id: string, nome: string, z: string): Ligacao => ({ id, nome, dominio: 'eletroduto', secao: 'redonda', diametro: '20', posicao: ['0', '0', z], direcao: ['0', '0', z === '0' ? '-1' : '1'], fluxo: 'ambos' });
function familia(id: string, categoria: Familia['categoria'], ligacoes: Ligacao[], posicoes?: number): Familia {
  const f: Familia = {
    ...structuredClone(FAMILIA_ARMARIO), id, nome: id, categoria, pecas: [], ferragens: [], conectores: [], planos: [], escolhas: [], tipos: [], tipoPadrao: undefined, corpos: [], ligacoes,
    parametros: [{ id: 'L', nome: 'L', tipo: 'comprimento', escopo: 'instancia', padrao: 1000, min: 1, max: 100000, passo: 1, grupo: 'D' }],
  };
  if (posicoes !== undefined) f.parametros = [...f.parametros, { id: 'posicoes', nome: 'Posições', tipo: 'inteiro', escopo: 'instancia', padrao: posicoes, min: 1, max: 96, passo: 1, grupo: 'Elétrica' }];
  return f;
}
const FAMS = (): Familia[] => [
  familia('qd_fam', 'dispositivo_eletrico', [eletroduto('a', 'a', '0')], 12),
  familia('cx_fam', 'dispositivo_eletrico', [eletroduto('a', 'a', '0'), eletroduto('b', 'b', '0'), eletroduto('c', 'c', '0')]),
  familia('tubo_fam', 'eletroduto', [eletroduto('a', 'a', '0'), eletroduto('b', 'b', 'L')]),
  familia('tom_fam', 'dispositivo_eletrico', [eletroduto('a', 'a', '0')]),
];
const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({ id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra });

function cena(): Project {
  const elementos: Component[] = [
    comp('qd', 'qd_fam', { ligacoes: { a: { componenteId: 't1', ligacaoId: 'a' } } }),
    comp('t1', 'tubo_fam', { values: { L: 3000 }, ligacoes: { a: { componenteId: 'qd', ligacaoId: 'a' }, b: { componenteId: 'cx', ligacaoId: 'a' } } }),
    comp('cx', 'cx_fam', { ligacoes: { a: { componenteId: 't1', ligacaoId: 'b' }, b: { componenteId: 't2', ligacaoId: 'a' }, c: { componenteId: 't3', ligacaoId: 'a' } } }),
    comp('t2', 'tubo_fam', { values: { L: 2000 }, ligacoes: { a: { componenteId: 'cx', ligacaoId: 'b' }, b: { componenteId: 'tom1', ligacaoId: 'a' } } }),
    comp('t3', 'tubo_fam', { values: { L: 1000 }, ligacoes: { a: { componenteId: 'cx', ligacaoId: 'c' }, b: { componenteId: 'tom2', ligacaoId: 'a' } } }),
    comp('tom1', 'tom_fam', { ligacoes: { a: { componenteId: 't2', ligacaoId: 'b' } } }),
    comp('tom2', 'tom_fam', { ligacoes: { a: { componenteId: 't3', ligacaoId: 'b' } } }),
  ];
  const c1: CircuitoEletrico = { id: 'cir_1', nome: 'C1', tipo: 'tomadas_uso_geral', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'tom1', potenciaVA: 500 }, { componenteId: 'tom2', potenciaVA: 500 }] };
  return { ...createEmptyProject('t'), componentFamilies: Object.fromEntries(FAMS().map((f) => [f.id, f])), elements: Object.fromEntries(elementos.map((e) => [e.id, e])), circuitosEletricos: { cir_1: c1 } };
}

describe('memoização do comprimento do circuito por versão do projeto', () => {
  it('vizinhança, caminhos e comprimento de peça são os mesmos objetos nas chamadas repetidas do mesmo projeto', () => {
    const p = cena();
    expect(vizinhosDaRede(p)).toBe(vizinhosDaRede(p));
    expect(caminhosDoQuadro(p, 'qd')).toBe(caminhosDoQuadro(p, 'qd'));
    expect(comprimentoDaPeca(p, p.elements.t1 as Component)).toBe(3);
    expect(comprimentoDoCircuito(p, p.circuitosEletricos!.cir_1!).comprimentoM).toBe(5);
    expect(comprimentoDoCircuito(p, p.circuitosEletricos!.cir_1!).porPonto.tom2).toBe(4);
  });

  it('projeto novo (edição) invalida o memo e recalcula o trajeto', () => {
    const store = new ProjectStore(cena());
    const antes = store.project;
    expect(caminhosDoQuadro(antes, 'qd')).toBe(caminhosDoQuadro(antes, 'qd'));
    const c1 = antes.circuitosEletricos!.cir_1!;
    expect(comprimentoDoCircuito(antes, c1).comprimentoM).toBe(5);
    store.exec({ type: 'updateComponent', id: 't1', patch: { values: { L: 5000 } } });
    const depois = store.project;
    expect(depois).not.toBe(antes);
    expect(caminhosDoQuadro(depois, 'qd')).not.toBe(caminhosDoQuadro(antes, 'qd'));
    expect(comprimentoDoCircuito(depois, depois.circuitosEletricos!.cir_1!).comprimentoM).toBe(7);
    expect(comprimentoDoCircuito(antes, c1).comprimentoM).toBe(5);
  });
});
