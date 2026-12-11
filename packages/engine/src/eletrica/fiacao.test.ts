import { createEmptyProject, familiaDaBiblioteca, type CircuitoEletrico, type Component, type ComandoEletrico, type Familia, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { avisosDeOcupacao, cabosPorSecaoECor, condutoresDoTrecho, configDaFiacao, diametroDoCabo, fiacaoDoProjeto } from './fiacao.ts';

/*
 * Fiação como objeto: os condutores de cada trecho saem dos circuitos, dos comandos de luz e da rede física. Cena sintética no
 * molde de `redeEletrica.test.ts`: qd -t1(3 m)- cx1 -t2(2 m)- cx2 -t3(1 m)- cxs, com as luminárias dentro de cx1 e cx2 e o interruptor em cxs.
 */

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_eletroduto_rigido', 'fam_caixa_octogonal', 'fam_caixa_4x2', 'fam_tomada_2p_t', 'fam_interruptor_simples', 'fam_luz_plafon'];
const FAMILIAS: Familia[] = IDS.map((id) => {
  const f = familiaDaBiblioteca(id);
  if (!f) throw new Error(`família ausente da biblioteca: ${id}`);
  return structuredClone(f);
});

const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});
const tubo = (id: string, L: number): Component => comp(id, 'fam_eletroduto_rigido', { typeId: 'dn20', values: { L } });

function ligar(els: Component[], pares: [string, string, string, string][]): Component[] {
  const por = new Map(els.map((e) => [e.id, { ...e, ligacoes: { ...(e.ligacoes ?? {}) } }]));
  for (const [a, la, b, lb] of pares) {
    por.get(a)!.ligacoes![la] = { componenteId: b, ligacaoId: lb };
    por.get(b)!.ligacoes![lb] = { componenteId: a, ligacaoId: la };
  }
  return [...por.values()];
}

const circuito = (id: string, tipo: CircuitoEletrico['tipo'], pontos: string[], extra: Partial<CircuitoEletrico> = {}): CircuitoEletrico => ({
  id, nome: id, tipo, quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: pontos.map((componenteId) => ({ componenteId, potenciaVA: 100 })), ...extra,
});

function cena(extra: Partial<Project> = {}, comandos: ComandoEletrico[] = [], mais: Component[] = [], circuitos?: CircuitoEletrico[]): Project {
  const base = ligar(
    [
      comp('qd', 'fam_quadro_distribuicao_eletrico'), tubo('t1', 3000), comp('cx1', 'fam_caixa_octogonal'), tubo('t2', 2000), comp('cx2', 'fam_caixa_octogonal'), tubo('t3', 1000), comp('cxs', 'fam_caixa_4x2'),
      comp('lamp1', 'fam_luz_plafon', { caixaId: 'cx1' }), comp('lamp2', 'fam_luz_plafon', { caixaId: 'cx2' }), comp('int1', 'fam_interruptor_simples', { caixaId: 'cxs' }),
      ...mais,
    ],
    [['qd', 'a', 't1', 'a'], ['t1', 'b', 'cx1', 'a'], ['cx1', 'b', 't2', 'a'], ['t2', 'b', 'cx2', 'a'], ['cx2', 'b', 't3', 'a'], ['t3', 'b', 'cxs', 'a']],
  );
  return {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    elements: Object.fromEntries(base.map((e) => [e.id, e])),
    circuitosEletricos: Object.fromEntries((circuitos ?? [circuito('C1', 'iluminacao', ['lamp1', 'lamp2', 'int1'])]).map((c) => [c.id, c])),
    comandosEletricos: Object.fromEntries(comandos.map((c) => [c.id, c])),
    ...extra,
  };
}
const simples: ComandoEletrico = { id: 'cmd1', interruptorId: 'int1', luminariaIds: ['lamp1', 'lamp2'], tipo: 'simples' };
const papeis = (p: Project, t: string): string[] => condutoresDoTrecho(p, t).map((c) => c.papel);

describe('fiacaoDoProjeto: comando simples (interruptor → 2 luminárias em cadeia pelas caixas)', () => {
  const p = cena({}, [simples]);

  it('t1 leva fase, neutro e terra; t2 soma o retorno; t3 leva fase e retorno', () => {
    expect(papeis(p, 't1')).toEqual(['fase', 'neutro', 'terra']);
    expect(papeis(p, 't2')).toEqual(['fase', 'neutro', 'terra', 'retorno']);
    expect(papeis(p, 't3')).toEqual(['fase', 'retorno']);
  });

  it('cada condutor traz seção, cor, circuito e o comando do retorno', () => {
    const t2 = condutoresDoTrecho(p, 't2');
    expect(t2.every((c) => c.circuitoId === 'C1' && c.secaoMm2 >= 1.5)).toBe(true);
    expect(t2.find((c) => c.papel === 'neutro')).toMatchObject({ corNome: 'azul', cor: '#1c7ed6' });
    expect(t2.find((c) => c.papel === 'retorno')).toMatchObject({ comandoId: 'cmd1', corNome: 'amarelo' });
  });

  it('é derivado: sem circuitos ou sem quadro não há condutor, e o projeto não é alterado', () => {
    expect(fiacaoDoProjeto(createEmptyProject('v')).condutores).toEqual([]);
    const antes = JSON.stringify(p);
    fiacaoDoProjeto(p);
    expect(JSON.stringify(p)).toBe(antes);
    const semQuadro = cena({}, [simples], [], [circuito('C1', 'iluminacao', ['lamp1', 'lamp2', 'int1'], { quadroId: undefined })]);
    expect(fiacaoDoProjeto(semQuadro).condutores).toEqual([]);
  });

  it('luminária sem comando recebe fase direta (sem retorno)', () => {
    const q = cena({}, []);
    expect(papeis(q, 't3')).toEqual([]);
    expect(papeis(q, 't1')).toEqual(['fase', 'neutro', 'terra']);
  });

  it('metros: soma das peças com a sobra percentual e a sobra por caixa configuráveis', () => {
    const neutro = fiacaoDoProjeto(p).condutores.find((c) => c.papel === 'neutro')!;
    expect(neutro.comprimentoM).toBeCloseTo(5, 2);
    const padrao = configDaFiacao(p);
    expect(neutro.comprimentoComSobraM).toBeCloseTo(5 * (1 + padrao.sobraPct / 100) + neutro.caixaIds.length * padrao.sobraPorCaixaM, 2);
    const q = cena({ dimensionamentoEletrico: { fiacao: { sobraPct: 0, sobraPorCaixaM: 0 } } }, [simples]);
    expect(fiacaoDoProjeto(q).condutores.find((c) => c.papel === 'neutro')!.comprimentoComSobraM).toBeCloseTo(5, 2);
  });

  it('cabos por seção e cor somam os metros de cada condutor', () => {
    const linhas = cabosPorSecaoECor(p);
    expect(linhas.map((l) => l.corNome).sort()).toEqual(['amarelo', 'azul', 'preto', 'verde']);
    const total = linhas.reduce((s, l) => s + l.comprimentoM, 0);
    expect(total).toBeCloseTo(fiacaoDoProjeto(p).condutores.reduce((s, c) => s + c.comprimentoM, 0), 2);
    expect(cabosPorSecaoECor(p, 'nada')).toEqual([]);
  });
});

describe('fiacaoDoProjeto: paralelo com viajantes', () => {
  const p = cena({}, [{ id: 'cmd1', interruptorId: 'int1', luminariaIds: ['lamp1', 'lamp2'], tipo: 'paralelo', interruptoresExtras: ['int2'] }], [comp('int2', 'fam_interruptor_simples', { caixaId: 'cx1' })], [circuito('C1', 'iluminacao', ['lamp1', 'lamp2', 'int1', 'int2'])]);

  it('dois viajantes entre os interruptores e o retorno sai do segundo', () => {
    expect(papeis(p, 't3')).toEqual(['fase', 'viajante', 'viajante']);
    expect(papeis(p, 't2')).toEqual(['fase', 'neutro', 'terra', 'retorno', 'viajante', 'viajante']);
    expect(papeis(p, 't1')).toEqual(['fase', 'neutro', 'terra']);
  });
});

describe('fiacaoDoProjeto: tomadas', () => {
  const p = cena({}, [], [comp('tom1', 'fam_tomada_2p_t', { caixaId: 'cx2' })], [circuito('C2', 'tomadas_uso_geral', ['tom1'])]);

  it('fase, neutro e terra do quadro até a tomada, com 2,5 mm² no mínimo', () => {
    expect(papeis(p, 't2')).toEqual(['fase', 'neutro', 'terra']);
    expect(papeis(p, 't3')).toEqual([]);
    expect(condutoresDoTrecho(p, 't1').every((c) => c.secaoMm2 >= 2.5)).toBe(true);
  });

  it('a escolha manual de seção do circuito vale para os condutores', () => {
    const q = { ...p, dimensionamentoEletrico: { escolhas: { C2: { secaoMm2: 6 } } } };
    expect(condutoresDoTrecho(q, 't1').every((c) => c.secaoMm2 === 6)).toBe(true);
  });

  it('ponto que a rede não alcança vai para semCaminho e não gera condutor', () => {
    const q = cena({}, [], [comp('tomX', 'fam_tomada_2p_t')], [circuito('C2', 'tomadas_uso_geral', ['tomX'])]);
    expect(fiacaoDoProjeto(q).condutores).toEqual([]);
    expect(fiacaoDoProjeto(q).semCaminho).toEqual([{ circuitoId: 'C2', componenteId: 'tomX' }]);
  });
});

describe('taxa de ocupação do eletroduto', () => {
  const p = cena({}, [simples]);

  it('calcula a área dos condutores sobre a área interna e não avisa abaixo do limite', () => {
    const t2 = fiacaoDoProjeto(p).trechos.t2!;
    const area = 4 * Math.PI * (diametroDoCabo(1.5) / 2) ** 2;
    expect(t2.ocupacao.areaCondutoresMm2).toBeCloseTo(area, 1);
    expect(t2.ocupacao.pct).toBeGreaterThan(0);
    expect(t2.ocupacao.pct!).toBeLessThan(40);
    expect(avisosDeOcupacao(p)).toEqual([]);
  });

  it('avisa quando passa do limite configurável (nota nova no projeto), sem bloquear', () => {
    const q = cena({ dimensionamentoEletrico: { fiacao: { ocupacaoMaxPct: 5 } } }, [simples]);
    const av = avisosDeOcupacao(q);
    expect(av.map((a) => a.elementId)).toEqual(['t1', 't2']);
    expect(av[0]).toMatchObject({ codigo: 'eletroduto_ocupacao_acima', limite: 5, condutores: 3 });
    expect(fiacaoDoProjeto(q).trechos.t2!.ocupacao.excede).toBe(true);
  });
});
