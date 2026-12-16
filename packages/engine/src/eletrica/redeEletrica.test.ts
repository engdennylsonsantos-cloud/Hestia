import { createEmptyProject, familiaDaBiblioteca, type CircuitoEletrico, type Component, type Familia, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { circuitosAgrupadosDoCircuito, circuitosPorTrecho, montarRedeEletrica, verificarRedeEletrica } from './redeEletrica.ts';

/*
 * Rede elétrica como grafo físico (ficha M59) sobre cenas sintéticas no molde de `quadroDeCargas.test.ts`:
 * qd -(t1)- cx, com os dispositivos DENTRO da caixa pelo `caixaId` (sem eletroduto até eles).
 */

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_eletroduto_rigido', 'fam_eletroduto_curva90', 'fam_caixa_4x2', 'fam_caixa_4x4', 'fam_caixa_passagem', 'fam_tomada_2p_t', 'fam_interruptor_simples'];
const FAMILIAS: Familia[] = IDS.map((id) => {
  const f = familiaDaBiblioteca(id);
  if (!f) throw new Error(`família ausente da biblioteca: ${id}`);
  return structuredClone(f);
});

const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});
const eletroduto = (id: string, L: number): Component => comp(id, 'fam_eletroduto_rigido', { typeId: 'dn20', values: { L } });
const curva = (id: string): Component => comp(id, 'fam_eletroduto_curva90', { typeId: 'dn20' });

/** Liga as duas portas nos dois sentidos (a conexão gravada é simétrica). */
function ligar(els: Component[], pares: [string, string, string, string][]): Component[] {
  const por = new Map(els.map((e) => [e.id, { ...e, ligacoes: { ...(e.ligacoes ?? {}) } }]));
  for (const [a, la, b, lb] of pares) {
    por.get(a)!.ligacoes![la] = { componenteId: b, ligacaoId: lb };
    por.get(b)!.ligacoes![lb] = { componenteId: a, ligacaoId: la };
  }
  return [...por.values()];
}

const circuito = (id: string, pontos: string[], extra: Partial<CircuitoEletrico> = {}): CircuitoEletrico => ({
  id, nome: id, tipo: 'tomadas_uso_geral', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: pontos.map((componenteId) => ({ componenteId, potenciaVA: 100 })), ...extra,
});

function projeto(elementos: Component[], circuitos: CircuitoEletrico[], extra: Partial<Project> = {}): Project {
  return {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    elements: Object.fromEntries(elementos.map((e) => [e.id, e])),
    circuitosEletricos: Object.fromEntries(circuitos.map((c) => [c.id, c])),
    ...extra,
  };
}

/** qd -(t1, 3 m)- cx; dispositivos dentro da caixa cx pelo caixaId. */
function cenaCaixa(dispositivos: Component[], circuitos: CircuitoEletrico[], caixaFamilia = 'fam_caixa_4x4', extra: Partial<Project> = {}): Project {
  const base = ligar(
    [comp('qd', 'fam_quadro_distribuicao_eletrico'), eletroduto('t1', 3000), comp('cx', caixaFamilia)],
    [['qd', 'a', 't1', 'a'], ['t1', 'b', 'cx', 'a']],
  );
  return projeto([...base, ...dispositivos], circuitos, extra);
}
const tom = (id: string, caixa?: string): Component => comp(id, 'fam_tomada_2p_t', caixa ? { caixaId: caixa } : {});
const int = (id: string, caixa?: string): Component => comp(id, 'fam_interruptor_simples', caixa ? { caixaId: caixa } : {});
const codigos = (p: Project): string[] => verificarRedeEletrica(p).map((a) => a.codigo);

describe('montarRedeEletrica', () => {
  it('tomada (C1) e interruptor (C2) com o mesmo caixaId: a caixa tem os dois e nenhum aviso de caixa', () => {
    const p = cenaCaixa([tom('tom1', 'cx'), int('int1', 'cx')], [circuito('C1', ['tom1']), circuito('C2', ['int1'])]);
    const rede = montarRedeEletrica(p);
    expect(rede.dispositivosDaCaixa.cx).toEqual(['int1', 'tom1']);
    expect(rede.nos.cx?.tipo).toBe('caixa');
    expect(rede.nos.tom1).toMatchObject({ tipo: 'dispositivo', caixaId: 'cx', circuitoIds: ['C1'] });
    expect(codigos(p)).not.toContain('dispositivo_sem_caixa');
    expect(codigos(p)).not.toContain('caixa_acima_do_limite');
  });

  it('o dispositivo dentro da caixa é vizinho dela mesmo sem eletroduto entre os dois', () => {
    const p = cenaCaixa([tom('tom1', 'cx')], [circuito('C1', ['tom1'])]);
    expect(montarRedeEletrica(p).arestas).toContainEqual(['cx', 'tom1']);
  });

  it('cena vazia e projeto sem quadro: não lançam e não avisam', () => {
    const vazio = createEmptyProject('v');
    expect(montarRedeEletrica(vazio).arestas).toEqual([]);
    expect(verificarRedeEletrica(vazio)).toEqual([]);
    expect(circuitosPorTrecho(vazio)).toEqual({});
    const semQuadro = projeto([tom('tom1')], [circuito('C1', ['tom1'], { quadroId: undefined })]);
    expect(() => verificarRedeEletrica(semQuadro)).not.toThrow();
    expect(circuitosAgrupadosDoCircuito(semQuadro, 'C1')).toBe(1);
  });
});

describe('circuitosPorTrecho e circuitosAgrupadosDoCircuito', () => {
  const p = cenaCaixa([tom('tom1', 'cx'), int('int1', 'cx')], [circuito('C1', ['tom1']), circuito('C2', ['int1'])]);

  it('os dois circuitos passam pelo eletroduto t1', () => {
    expect(circuitosPorTrecho(p).t1).toEqual(['C1', 'C2']);
  });

  it('agrupados: 2 com os dois no trecho, 1 sozinho, 1 sem caminho', () => {
    expect(circuitosAgrupadosDoCircuito(p, 'C1')).toBe(2);
    const so = cenaCaixa([tom('tom1', 'cx')], [circuito('C1', ['tom1'])]);
    expect(circuitosAgrupadosDoCircuito(so, 'C1')).toBe(1);
    const solta = cenaCaixa([tom('tom9')], [circuito('C9', ['tom9'])]);
    expect(circuitosAgrupadosDoCircuito(solta, 'C9')).toBe(1);
    expect(circuitosAgrupadosDoCircuito(p, 'inexistente')).toBe(1);
  });
});

describe('verificarRedeEletrica: limites configuráveis', () => {
  const quatro = (): Project => cenaCaixa(
    [tom('a1', 'cx'), tom('a2', 'cx'), tom('a3', 'cx'), tom('a4', 'cx')],
    ['a1', 'a2', 'a3', 'a4'].map((id, i) => circuito(`C${i + 1}`, [id])),
  );

  it('4 circuitos no mesmo eletroduto com limite 3: eletroduto_acima_do_limite (valor 4, limite 3)', () => {
    const aviso = verificarRedeEletrica(quatro()).find((a) => a.codigo === 'eletroduto_acima_do_limite');
    expect(aviso).toMatchObject({ elementId: 't1', valor: 4, limite: 3 });
  });

  it('com a nota em 4 não avisa', () => {
    const p = { ...quatro(), notasProjeto: { 'eletrica.maxCircuitosPorEletroduto': { valor: 4 } } };
    expect(codigos(p)).not.toContain('eletroduto_acima_do_limite');
  });

  it('4 dispositivos numa caixa 4x2 (limite 3): caixa_acima_do_limite com valor 4 e limite 3', () => {
    const p = cenaCaixa([tom('a1', 'cx'), tom('a2', 'cx'), tom('a3', 'cx'), tom('a4', 'cx')], [circuito('C1', ['a1', 'a2', 'a3', 'a4'])], 'fam_caixa_4x2');
    expect(verificarRedeEletrica(p).find((a) => a.codigo === 'caixa_acima_do_limite')).toMatchObject({ elementId: 'cx', valor: 4, limite: 3 });
    // o mesmo número cabe na 4x4 (limite 6)
    const q = cenaCaixa([tom('a1', 'cx'), tom('a2', 'cx'), tom('a3', 'cx'), tom('a4', 'cx')], [circuito('C1', ['a1', 'a2', 'a3', 'a4'])]);
    expect(codigos(q)).not.toContain('caixa_acima_do_limite');
  });

  it('dispositivo de parede sem caixaId e sem ligação a caixa: dispositivo_sem_caixa', () => {
    const p = cenaCaixa([tom('solta')], [circuito('C1', ['solta'])]);
    expect(verificarRedeEletrica(p).find((a) => a.codigo === 'dispositivo_sem_caixa')).toMatchObject({ elementId: 'solta' });
  });

  it('caixa sem dispositivo e sem eletroduto: caixa_vazia; com dispositivo e sem eletroduto: caixa_sem_eletroduto', () => {
    const vazia = projeto([comp('cx', 'fam_caixa_4x2')], []);
    expect(verificarRedeEletrica(vazia)).toEqual([{ codigo: 'caixa_vazia', elementId: 'cx' }]);
    const semTubo = projeto([comp('cx', 'fam_caixa_4x2'), tom('tom1', 'cx')], []);
    expect(codigos(semTubo)).toContain('caixa_sem_eletroduto');
    expect(codigos(semTubo)).not.toContain('caixa_vazia');
  });

  it('caixa de passagem com mais circuitos que o limite avisa', () => {
    const ds = ['a1', 'a2', 'a3'].map((id) => tom(id, 'cx'));
    const p = cenaCaixa(ds, ds.map((d, i) => circuito(`C${i + 1}`, [d.id])), 'fam_caixa_passagem', { notasProjeto: { 'eletrica.maxCircuitosPorCaixaPassagem': { valor: 2 } } });
    expect(verificarRedeEletrica(p).find((a) => a.codigo === 'caixa_passagem_acima_do_limite')).toMatchObject({ elementId: 'cx', valor: 3, limite: 2 });
  });

  it('eletroduto reto de 16 m sem caixa: trecho_sem_caixa_longo (limite 15 m)', () => {
    // A peça de eletroduto vai até 6 m: o trecho reto de 16 m é uma corrida de três peças ligadas.
    const trecho = (a: number, b: number, c: number): Project => projeto(
      ligar([comp('qd', 'fam_quadro_distribuicao_eletrico'), eletroduto('t1', a), eletroduto('t2', b), eletroduto('t3', c), comp('cx', 'fam_caixa_4x4')],
        [['qd', 'a', 't1', 'a'], ['t1', 'b', 't2', 'a'], ['t2', 'b', 't3', 'a'], ['t3', 'b', 'cx', 'a']]), []);
    expect(verificarRedeEletrica(trecho(6000, 6000, 4000)).find((a) => a.codigo === 'trecho_sem_caixa_longo')).toMatchObject({ elementId: 't1', valor: 16000, limite: 15000 });
    expect(codigos(trecho(6000, 6000, 2000))).not.toContain('trecho_sem_caixa_longo');
  });

  it('4 curvas entre caixas (limite 3): curvas_entre_caixas', () => {
    const pecas = [comp('cxA', 'fam_caixa_4x4'), curva('c1'), eletroduto('t1', 500), curva('c2'), eletroduto('t2', 500), curva('c3'), eletroduto('t3', 500), curva('c4'), comp('cxB', 'fam_caixa_4x4')];
    const p = projeto(
      ligar(pecas, [['cxA', 'a', 'c1', 'a'], ['c1', 'b', 't1', 'a'], ['t1', 'b', 'c2', 'a'], ['c2', 'b', 't2', 'a'], ['t2', 'b', 'c3', 'a'], ['c3', 'b', 't3', 'a'], ['t3', 'b', 'c4', 'a'], ['c4', 'b', 'cxB', 'a']]),
      [],
    );
    expect(verificarRedeEletrica(p).find((a) => a.codigo === 'curvas_entre_caixas')).toMatchObject({ valor: 4, limite: 3 });
    const menos = projeto(ligar(pecas.slice(0, 6).concat([comp('cxB', 'fam_caixa_4x4')]), [['cxA', 'a', 'c1', 'a'], ['c1', 'b', 't1', 'a'], ['t1', 'b', 'c2', 'a'], ['c2', 'b', 't2', 'a'], ['t2', 'b', 'c3', 'a'], ['c3', 'b', 'cxB', 'a']]), []);
    expect(codigos(menos)).not.toContain('curvas_entre_caixas');
  });

  it('nunca altera o projeto', () => {
    const p = quatro();
    const antes = JSON.stringify(p);
    verificarRedeEletrica(p);
    montarRedeEletrica(p);
    expect(JSON.stringify(p)).toBe(antes);
  });
});
