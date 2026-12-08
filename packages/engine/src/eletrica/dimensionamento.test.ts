import { createEmptyProject, familiaDaBiblioteca, tabelasDoProjeto, type CircuitoEletrico, type Component, type Familia, type Project, type TabelasDimensionamento } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { AVISO_DIMENSIONAMENTO, dimensionarCircuito, dimensionarProjeto, verificarEscolha, type EntradaDimensionamento } from './dimensionamento.ts';

/*
 * Dimensionamento básico (ficha M65): os casos numéricos da ficha com as tabelas padrão, a propriedade `Ib ≤ In ≤ Iz` e uma cena
 * do projeto no molde de `quadroDeCargas.test.ts` (qd - t1 - cx - t2/t3). Os valores esperados saem de contas feitas à mão.
 */

const PADRAO: TabelasDimensionamento = tabelasDoProjeto(createEmptyProject('t'));

const entrada = (extra: Partial<EntradaDimensionamento>): EntradaDimensionamento => ({ tipo: 'iluminacao', tensaoV: 127, potenciaVA: 600, comprimentoM: 12, agrupados: 1, ...extra });
const tem = (avisos: string[], trecho: string): boolean => avisos.some((a) => a.toLowerCase().includes(trecho.toLowerCase()));

describe('dimensionarCircuito: casos da ficha', () => {
  it('A: iluminação 600 VA, 127 V, 12 m', () => {
    const r = dimensionarCircuito(entrada({}), PADRAO);
    expect(r.situacao).toBe('ok');
    expect(r.correnteProjetoA).toBeCloseTo(4.7244, 3);
    expect(r.secaoSugeridaMm2).toBe(1.5);
    expect(r.correnteAdmissivelA).toBeCloseTo(17.5, 6);
    expect(r.disjuntorSugeridoA).toBe(6);
    expect(r.quedaPct).toBeCloseTo(1.0595, 3);
    expect(r.motivoDaSecao).toBe('minima_do_uso');
    expect(r.avisos[0]).toBe(AVISO_DIMENSIONAMENTO);
  });

  it('B: tomadas 2200 VA, 25 m: a queda obriga a seção 4', () => {
    const r = dimensionarCircuito(entrada({ tipo: 'tomadas_uso_geral', potenciaVA: 2200, comprimentoM: 25 }), PADRAO);
    expect(r.correnteProjetoA).toBeCloseTo(17.3228, 3);
    expect(r.secaoSugeridaMm2).toBe(4);
    expect(r.correnteAdmissivelA).toBeCloseTo(32, 6);
    expect(r.disjuntorSugeridoA).toBe(20);
    expect(r.quedaPct).toBeCloseTo(3.0349, 3);
    expect(r.motivoDaSecao).toBe('queda');
  });

  it('B2: queda máxima 5 % deixa a seção 2.5', () => {
    const r = dimensionarCircuito(entrada({ tipo: 'tomadas_uso_geral', potenciaVA: 2200, comprimentoM: 25 }), { ...PADRAO, quedaMaximaPct: 5 });
    expect(r.secaoSugeridaMm2).toBe(2.5);
    expect(r.correnteAdmissivelA).toBeCloseTo(24, 6);
    expect(r.disjuntorSugeridoA).toBe(20);
    expect(r.quedaPct).toBeCloseTo(4.8558, 3);
    expect(r.motivoDaSecao).toBe('minima_do_uso');
  });

  it('C: uso específico 5500 VA, 220 V, 8 m, 2 agrupados: a corrente obriga a seção 4', () => {
    const r = dimensionarCircuito(entrada({ tipo: 'tomadas_uso_especifico', tensaoV: 220, potenciaVA: 5500, comprimentoM: 8, agrupados: 2 }), PADRAO);
    expect(r.fatorAgrupamento).toBeCloseTo(0.8, 6);
    expect(r.correnteProjetoA).toBeCloseTo(25, 6);
    expect(r.secaoSugeridaMm2).toBe(4);
    expect(r.correnteAdmissivelA).toBeCloseTo(25.6, 6);
    expect(r.disjuntorSugeridoA).toBe(25);
    expect(r.quedaPct).toBeCloseTo(0.8091, 3);
    expect(r.motivoDaSecao).toBe('corrente');
  });

  it('D: carga acima da maior seção da tabela', () => {
    const r = dimensionarCircuito(entrada({ tipo: 'tomadas_uso_geral', potenciaVA: 20000, comprimentoM: 10 }), PADRAO);
    expect(r.situacao).toBe('excede_tabela');
    expect(r.correnteProjetoA).toBeCloseTo(157.48, 2);
    expect(r.secaoSugeridaMm2).toBeNull();
    expect(r.disjuntorSugeridoA).toBeNull();
    expect(tem(r.avisos, 'maior seção da tabela')).toBe(true);
  });

  it('E: sem comprimento dimensiona só por corrente e seção mínima', () => {
    const r = dimensionarCircuito(entrada({ comprimentoM: null }), PADRAO);
    expect(r.situacao).toBe('sem_comprimento');
    expect(r.secaoSugeridaMm2).toBe(1.5);
    expect(r.disjuntorSugeridoA).toBe(6);
    expect(r.quedaPct).toBeNull();
    expect(r.avisos).toHaveLength(2);
    expect(tem(r.avisos, 'queda de tensão não calculada')).toBe(true);
  });

  it('F: tensão zero é dado inválido', () => {
    const r = dimensionarCircuito(entrada({ tensaoV: 0 }), PADRAO);
    expect(r.situacao).toBe('dados_invalidos');
    expect(r.correnteProjetoA).toBeNull();
    expect(r.secaoSugeridaMm2).toBeNull();
    expect(r.disjuntorSugeridoA).toBeNull();
    expect(r.avisos[0]).toBe(AVISO_DIMENSIONAMENTO);
  });

  it('F2: potência negativa, não finita e agrupados menor que 1 são dados inválidos', () => {
    expect(dimensionarCircuito(entrada({ potenciaVA: -1 }), PADRAO).situacao).toBe('dados_invalidos');
    expect(dimensionarCircuito(entrada({ potenciaVA: Number.NaN }), PADRAO).situacao).toBe('dados_invalidos');
    expect(dimensionarCircuito(entrada({ agrupados: 0 }), PADRAO).situacao).toBe('dados_invalidos');
  });

  it('G: potência zero fica na seção mínima com o primeiro disjuntor e aviso de circuito sem carga', () => {
    const r = dimensionarCircuito(entrada({ potenciaVA: 0 }), PADRAO);
    expect(r.situacao).toBe('ok');
    expect(r.correnteProjetoA).toBe(0);
    expect(r.secaoSugeridaMm2).toBe(1.5);
    expect(r.disjuntorSugeridoA).toBe(6);
    expect(r.quedaPct).toBe(0);
    expect(tem(r.avisos, 'sem carga')).toBe(true);
  });

  it('H: 12 circuitos agrupados usam a última linha do fator (0,50)', () => {
    const r = dimensionarCircuito(entrada({ tipo: 'tomadas_uso_especifico', tensaoV: 220, potenciaVA: 5500, comprimentoM: 8, agrupados: 12 }), PADRAO);
    expect(r.fatorAgrupamento).toBeCloseTo(0.5, 6);
    expect(r.secaoSugeridaMm2).toBe(10);
    expect(r.correnteAdmissivelA).toBeCloseTo(28.5, 6);
    expect(r.disjuntorSugeridoA).toBe(25);
    expect(r.motivoDaSecao).toBe('corrente');
  });

  it('J: tabela de disjuntores editada muda o disjuntor sugerido', () => {
    expect(dimensionarCircuito(entrada({}), { ...PADRAO, disjuntoresA: [10, 20] }).disjuntorSugeridoA).toBe(10);
  });

  it('seção mínima do uso vem da tabela', () => {
    expect(dimensionarCircuito(entrada({ tipo: 'tomadas_uso_geral', potenciaVA: 100 }), PADRAO).secaoSugeridaMm2).toBe(2.5);
  });
});

describe('verificarEscolha', () => {
  const casoB = entrada({ tipo: 'tomadas_uso_geral', potenciaVA: 2200, comprimentoM: 25 });

  it('I: seção 2.5 com disjuntor 25 A avisa capacidade do condutor e queda', () => {
    const r = verificarEscolha(casoB, PADRAO, { secaoMm2: 2.5, disjuntorA: 25 });
    expect(r.secaoSugeridaMm2).toBe(2.5);
    expect(r.disjuntorSugeridoA).toBe(25);
    expect(r.correnteAdmissivelA).toBeCloseTo(24, 6);
    expect(tem(r.avisos, 'disjuntor acima da capacidade do condutor')).toBe(true);
    expect(tem(r.avisos, 'queda de tensão acima do limite')).toBe(true);
  });

  it('o que falta na escolha vem da sugestão', () => {
    const r = verificarEscolha(casoB, PADRAO, { disjuntorA: 25 });
    expect(r.secaoSugeridaMm2).toBe(4);
    expect(r.disjuntorSugeridoA).toBe(25);
    expect(r.avisos).toHaveLength(1);
  });

  it('condutor que não suporta a corrente, disjuntor pequeno e seção abaixo do mínimo', () => {
    const r = verificarEscolha(entrada({ tipo: 'tomadas_uso_geral', potenciaVA: 4000, comprimentoM: 5 }), PADRAO, { secaoMm2: 1.5, disjuntorA: 10 });
    expect(tem(r.avisos, 'condutor não suporta a corrente')).toBe(true);
    expect(tem(r.avisos, 'disjuntor menor que a corrente de projeto')).toBe(true);
    expect(tem(r.avisos, 'abaixo do mínimo')).toBe(true);
  });

  it('nunca recusa: seção fora da tabela só avisa', () => {
    const r = verificarEscolha(casoB, PADRAO, { secaoMm2: 3 });
    expect(r.secaoSugeridaMm2).toBe(3);
    expect(r.correnteAdmissivelA).toBeNull();
    expect(tem(r.avisos, 'fora da tabela')).toBe(true);
  });
});

describe('propriedade: resultado ok respeita Ib ≤ In ≤ Iz e a queda máxima', () => {
  it('varre potências, comprimentos, tensões e agrupamentos', () => {
    let casos = 0;
    for (const tipo of ['iluminacao', 'tomadas_uso_geral', 'tomadas_uso_especifico'] as const) {
      for (const tensaoV of [127, 220]) {
        for (const potenciaVA of [0, 100, 600, 1500, 2200, 3500, 5500, 8000]) {
          for (const comprimentoM of [0, 3, 12, 25, 60]) {
            for (const agrupados of [1, 2, 4, 9, 15]) {
              const r = dimensionarCircuito({ tipo, tensaoV, potenciaVA, comprimentoM, agrupados }, PADRAO);
              if (r.situacao !== 'ok') continue;
              casos++;
              expect(r.correnteProjetoA!).toBeLessThanOrEqual(r.disjuntorSugeridoA! + 1e-9);
              expect(r.disjuntorSugeridoA!).toBeLessThanOrEqual(r.correnteAdmissivelA! + 1e-9);
              expect(r.quedaPct!).toBeLessThanOrEqual(PADRAO.quedaMaximaPct + 1e-9);
              expect(r.secaoSugeridaMm2!).toBeGreaterThanOrEqual(r.secaoMinimaMm2);
            }
          }
        }
      }
    }
    expect(casos).toBeGreaterThan(100);
  });
});

// --- cena do projeto ------------------------------------------------------------------------------------------------------

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_eletroduto_rigido', 'fam_caixa_4x4', 'fam_tomada_2p_t', 'fam_interruptor_simples'];
const FAMILIAS: Familia[] = IDS.map((id) => {
  const f = familiaDaBiblioteca(id);
  if (!f) throw new Error(`família ausente da biblioteca: ${id}`);
  return structuredClone(f);
});

const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});
const eletroduto = (id: string, L: number, lig: Component['ligacoes']): Component => comp(id, 'fam_eletroduto_rigido', { typeId: 'dn20', values: { L }, ligacoes: lig });
const circuito = (id: string, extra: Partial<CircuitoEletrico> = {}): CircuitoEletrico => ({ id, nome: id.toUpperCase(), tipo: 'tomadas_uso_geral', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: [], ...extra });

/** qd -(t1 3 m)- cx -(t2 2 m)- tom1 e cx -(t3 1 m)- int1; C2 com 700 VA; circuito vazio C3. */
function cena(extra: Partial<Project> = {}): Project {
  const elementos: Component[] = [
    comp('qd', 'fam_quadro_distribuicao_eletrico', { values: { posicoes: 6 }, ligacoes: { a: { componenteId: 't1', ligacaoId: 'a' } } }),
    eletroduto('t1', 3000, { a: { componenteId: 'qd', ligacaoId: 'a' }, b: { componenteId: 'cx', ligacaoId: 'a' } }),
    comp('cx', 'fam_caixa_4x4', { ligacoes: { a: { componenteId: 't1', ligacaoId: 'b' }, b: { componenteId: 't2', ligacaoId: 'a' }, c: { componenteId: 't3', ligacaoId: 'a' } } }),
    eletroduto('t2', 2000, { a: { componenteId: 'cx', ligacaoId: 'b' }, b: { componenteId: 'tom1', ligacaoId: 'a' } }),
    eletroduto('t3', 1000, { a: { componenteId: 'cx', ligacaoId: 'c' }, b: { componenteId: 'int1', ligacaoId: 'a' } }),
    comp('tom1', 'fam_tomada_2p_t', { ligacoes: { a: { componenteId: 't2', ligacaoId: 'b' } } }),
    comp('int1', 'fam_interruptor_simples', { ligacoes: { a: { componenteId: 't3', ligacaoId: 'b' } } }),
  ];
  return {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    elements: Object.fromEntries(elementos.map((e) => [e.id, e])),
    circuitosEletricos: {
      cir_2: circuito('cir_2', { nome: 'C2', pontos: [{ componenteId: 'tom1', potenciaVA: 600 }, { componenteId: 'int1', potenciaVA: 100 }] }),
      cir_3: circuito('cir_3', { nome: 'C3', pontos: [] }),
    },
    quadrosEletricos: { qd: { id: 'qd', nome: 'QD 1A' } },
    ...extra,
  };
}

describe('dimensionarProjeto', () => {
  it('C2: 700 VA, 127 V, traçado de 5 m', () => {
    const d = dimensionarProjeto(cena())['cir_2']!;
    expect(d.sugestao.correnteProjetoA).toBeCloseTo(5.5118, 3);
    expect(d.sugestao.secaoSugeridaMm2).toBe(2.5);
    expect(d.sugestao.disjuntorSugeridoA).toBe(6);
    expect(d.sugestao.quedaPct).toBeCloseTo(0.309, 3);
    expect(d.escolha).toBeNull();
    expect(d.final).toBe(d.sugestao);
  });

  it('circuito sem pontos: potência 0 e aviso de circuito vazio', () => {
    const d = dimensionarProjeto(cena())['cir_3']!;
    expect(d.sugestao.correnteProjetoA).toBe(0);
    expect(tem(d.sugestao.avisos, 'circuito vazio')).toBe(true);
  });

  it('escolha gravada aparece em `final` e a sugestão fica intacta', () => {
    const p = cena({ dimensionamentoEletrico: { escolhas: { cir_2: { secaoMm2: 4, disjuntorA: 10 } } } });
    const d = dimensionarProjeto(p)['cir_2']!;
    expect(d.final).toBe(d.escolha);
    expect(d.final.secaoSugeridaMm2).toBe(4);
    expect(d.final.disjuntorSugeridoA).toBe(10);
    expect(d.sugestao.secaoSugeridaMm2).toBe(2.5);
  });

  it('não altera o projeto e usa as tabelas editadas', () => {
    const p = cena({ dimensionamentoEletrico: { tabelas: { disjuntoresA: [10, 20] } } });
    const antes = structuredClone(p);
    expect(dimensionarProjeto(p)['cir_2']!.sugestao.disjuntorSugeridoA).toBe(10);
    expect(p).toEqual(antes);
  });

  it('projeto sem circuitos devolve mapa vazio', () => {
    expect(dimensionarProjeto(createEmptyProject('t'))).toEqual({});
  });
});
