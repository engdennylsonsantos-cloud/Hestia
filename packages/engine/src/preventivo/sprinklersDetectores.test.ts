import type { Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { casaDeTresComodos, comComponentes, componenteDeTeste, familiaHidranteTeste, familiaPlacaTeste, salaIsolada } from './fixturePreventivo.ts';
import { verificarDetectores, verificarSprinklers } from './sprinklersDetectores.ts';

/* Ficha M96: conferência de chuveiros (5 códigos) e de detectores (3 códigos, só avisos). */

const SPK = 'fam_inc_sprinkler_pendente';
const DET = 'fam_inc_detector_fumaca';
const sala = (l: number, a: number) => salaIsolada(l, a, [familiaHidranteTeste(SPK), familiaPlacaTeste(DET)]);
const cod = (l: { codigo: string }[]): string[] => l.map((x) => x.codigo);
const comNotas = (p: Project, n: Record<string, number>): Project => ({ ...p, notasProjeto: Object.fromEntries(Object.entries(n).map(([k, valor]) => [k, { valor }])) });
const ligado = (p: Project, id: string): Project => ({ ...p, elements: { ...p.elements, [id]: { ...p.elements[id]!, ligacoes: { entrada: { componenteId: 'x', ligacaoId: 'a' } } } as never } });

describe('verificarSprinklers', () => {
  it('grade correta de 6 x 6: só falta a rede', () => {
    const p = comComponentes(sala(6, 6), [1.5, 4.5].flatMap((x, i) => [1.5, 4.5].map((y, j) => componenteDeTeste(`s${i}${j}`, SPK, x, y))));
    expect(cod(verificarSprinklers(p, 'lv_0')).filter((c) => c !== 'sprinkler_sem_rede')).toEqual([]);
    expect(cod(verificarSprinklers(p, 'lv_0')).filter((c) => c === 'sprinkler_sem_rede')).toHaveLength(4);
  });

  it('espaçamento acima: dois chuveiros a 4 m com limite de 3 m; a nota resolve', () => {
    const p = comComponentes(sala(8, 4), [componenteDeTeste('a', SPK, 2, 2), componenteDeTeste('b', SPK, 6, 2)]);
    const a = verificarSprinklers(p, 'lv_0').find((x) => x.codigo === 'sprinkler_espacamento_acima');
    expect(a).toMatchObject({ valor: 4000, limite: 3000 });
    expect(cod(verificarSprinklers(comNotas(p, { 'incendio.sprinkler.espacamentoMax': 5000 }), 'lv_0'))).not.toContain('sprinkler_espacamento_acima');
  });

  it('longe e perto da parede', () => {
    const longe = comComponentes(sala(8, 8), [componenteDeTeste('a', SPK, 4, 4)]);
    expect(verificarSprinklers(longe, 'lv_0').find((x) => x.codigo === 'sprinkler_longe_da_parede')).toMatchObject({ elementId: 'a', valor: 4000, limite: 1500 });
    const perto = comComponentes(sala(3, 3), [componenteDeTeste('a', SPK, 0.05, 1.5)]);
    expect(verificarSprinklers(perto, 'lv_0').find((x) => x.codigo === 'sprinkler_perto_da_parede')).toMatchObject({ valor: 50, limite: 100 });
  });

  it('sprinkler_sem_rede some quando a entrada é ligada', () => {
    const p = comComponentes(sala(3, 3), [componenteDeTeste('a', SPK, 1.5, 1.5)]);
    expect(cod(verificarSprinklers(p, 'lv_0'))).toContain('sprinkler_sem_rede');
    expect(cod(verificarSprinklers(ligado(p, 'a'), 'lv_0'))).not.toContain('sprinkler_sem_rede');
  });

  it('ambiente_sem_sprinkler: há chuveiro num ambiente e os outros dois não têm', () => {
    const p = comComponentes(casaDeTresComodos({ familias: [familiaHidranteTeste(SPK)] }), [componenteDeTeste('a', SPK, 2.5, 4)]);
    const sem = verificarSprinklers(p, 'lv_0').filter((x) => x.codigo === 'ambiente_sem_sprinkler');
    expect(sem.flatMap((x) => x.ambientes ?? []).sort()).toEqual(['r_norte', 'r_sul']);
  });

  it('sem chuveiro nenhum não avisa; nível inexistente não lança', () => {
    expect(verificarSprinklers(sala(6, 6).project, 'lv_0')).toEqual([]);
    expect(verificarSprinklers(sala(6, 6).project, 'nao_existe')).toEqual([]);
  });
});

describe('verificarDetectores', () => {
  it('dois detectores a 9000 mm: espaçamento acima de 8000; com a nota em 10000 o aviso some', () => {
    const p = comComponentes(sala(12, 4), [componenteDeTeste('a', DET, 1.5, 2), componenteDeTeste('b', DET, 10.5, 2)]);
    expect(verificarDetectores(p, 'lv_0').find((x) => x.codigo === 'detector_espacamento_acima')).toMatchObject({ valor: 9000, limite: 8000 });
    expect(cod(verificarDetectores(comNotas(p, { 'incendio.detector.espacamento': 10000 }), 'lv_0'))).not.toContain('detector_espacamento_acima');
  });

  it('detector longe da parede: no meio de um salão de 12 x 12 m', () => {
    const p = comComponentes(sala(12, 12), [componenteDeTeste('a', DET, 6, 6)]);
    expect(verificarDetectores(p, 'lv_0').find((x) => x.codigo === 'detector_longe_da_parede')).toMatchObject({ valor: 6000, limite: 4000 });
  });

  it('só avisos: nenhuma função devolve posição de detector', () => {
    const p = comComponentes(sala(6, 6), [componenteDeTeste('a', DET, 3, 3)]);
    for (const a of verificarDetectores(p, 'lv_0')) expect(Object.keys(a).sort()).toEqual(expect.arrayContaining(['codigo', 'nivelId']));
    expect(verificarDetectores(sala(6, 6).project, 'lv_0')).toEqual([]);
  });
});
