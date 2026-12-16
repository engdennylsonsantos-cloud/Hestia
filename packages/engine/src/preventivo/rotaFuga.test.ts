import type { Familia, ProjectStore } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { casaDeTresComodos, comComponentes, componenteDeTeste, familiaPlacaTeste } from './fixturePreventivo.ts';
import { portasDoNivel } from './portas.ts';
import { comprimentoDaPolilinhaMm, larguraLivreMinimaMm, medirRota, pontosDaRotaEmMetros, verificarRotasDeFuga } from './rotaFuga.ts';

/* Ficha M98: medir a rota e os 6 códigos de conferência. Casa 10 x 8 m; saída pela parede oeste (x = 0) em y = 4. */

const porta = (s: ProjectStore, id: string, hostId: string, offset: number): void =>
  void s.exec({ type: 'addOpening', opening: { id, kind: 'door', typeId: 'ot_p90', hostId, offset, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });

/** Casa com a porta de saída na parede oeste e a rota marcada até ela. */
function casaComSaida(pontosMm: [number, number][] = [[4000, 4000], [0, 4000]], comSaida = true, familias: Familia[] = []): ProjectStore {
  const s = casaDeTresComodos({ familias });
  porta(s, 'saida', 'ext_0', 4);
  s.exec({ type: 'addRotaFuga', rota: { id: 'rf1', nivelId: 'lv_0', nome: 'Rota 1', pontos: pontosMm, ...(comSaida ? { saidaId: 'saida' } : {}) } });
  return s;
}
const codigos = (s: ProjectStore): string[] => verificarRotasDeFuga(s.project, 'lv_0').map((a) => a.codigo);
const comNotas = (s: ProjectStore, notas: Record<string, number>): ProjectStore => {
  for (const [chave, valor] of Object.entries(notas)) s.exec({ type: 'setNotaProjeto', chave, valor });
  return s;
};

describe('medirRota', () => {
  it('mede ao longo da polilinha, não em linha reta', () => {
    expect(comprimentoDaPolilinhaMm(pontosDaRotaEmMetros({ id: 'a', nivelId: 'lv_0', nome: 'x', pontos: [[0, 0], [3000, 0], [3000, 4000]] }))).toBeCloseTo(7000, 6);
    const s = casaComSaida([[4000, 7000], [4000, 4000], [0, 4000]]);
    const m = medirRota(s.project, 'rf1');
    expect(m.comprimentoMm).toBeCloseTo(7000, 3);
    expect(m.atravessaParede).toBe(false);
  });

  it('rota que cruza a divisória sem porta atravessa parede e não tem alternativa', () => {
    const s = casaComSaida([[2000, 2000], [8000, 2000]]);
    const m = medirRota(s.project, 'rf1');
    expect(m.atravessaParede).toBe(true);
    expect(m.alternativaMm).toBeUndefined();
  });

  it('com porta na divisória a rota passa; a alternativa a pé aparece quando a rota reta cruza outra parede', () => {
    const s = casaDeTresComodos({ portaDivisoriaY: 3 });
    s.exec({ type: 'addRotaFuga', rota: { id: 'rf1', nivelId: 'lv_0', nome: 'R', pontos: [[2000, 3000], [8000, 3000]] } });
    expect(medirRota(s.project, 'rf1').atravessaParede).toBe(false);
    const t = casaDeTresComodos({ portaDivisoriaY: 3, portaLesteX: 8 }); // a rota termina no ambiente norte: a pé, pelas duas portas
    t.exec({ type: 'addRotaFuga', rota: { id: 'rf1', nivelId: 'lv_0', nome: 'R', pontos: [[2000, 2000], [8000, 6000]] } });
    const m = medirRota(t.project, 'rf1');
    expect(m.atravessaParede).toBe(true);
    expect(m.alternativaMm).toBeGreaterThan(m.comprimentoMm * 0.9);
  });

  it('rota inexistente: zeros, sem lançar', () => {
    expect(medirRota(casaDeTresComodos().project, 'nao_existe')).toEqual({ comprimentoMm: 0, atravessaParede: false });
  });
});

describe('larguraLivreMinimaMm', () => {
  it('sala oeste: cerca de 4,95 m entre a parede externa e a divisória', () => {
    const l = larguraLivreMinimaMm(casaDeTresComodos().project, 'lv_0', [{ x: 2.5, y: 1 }, { x: 2.5, y: 7 }]);
    expect(l).not.toBeNull();
    expect(l!).toBeGreaterThan(4800);
    expect(l!).toBeLessThan(5100);
  });
});

describe('verificarRotasDeFuga', () => {
  it('rota curta com saída de porta 90: só saída estreita e saída sem placa', () => {
    const c = codigos(casaComSaida());
    expect(c).toContain('saida_estreita');
    expect(c).toContain('saida_sem_placa');
    expect(c).not.toContain('rota_acima_da_distancia');
    expect(c).not.toContain('rota_sem_saida');
    expect(c).not.toContain('rota_atravessa_parede');
  });

  it('saida_estreita carrega a largura e o limite; sobe-se o limite pela nota e o aviso some', () => {
    const s = casaComSaida();
    expect(verificarRotasDeFuga(s.project, 'lv_0').find((a) => a.codigo === 'saida_estreita')).toMatchObject({ elementId: 'saida', valor: 900, limite: 1100 });
    comNotas(s, { 'incendio.fuga.larguraMinSaida': 800 });
    expect(codigos(s)).not.toContain('saida_estreita');
  });

  it('rota_acima_da_distancia pela nota, e some ao subir a nota', () => {
    const s = comNotas(casaComSaida(), { 'incendio.fuga.distanciaMax': 3000 });
    const a = verificarRotasDeFuga(s.project, 'lv_0').find((x) => x.codigo === 'rota_acima_da_distancia');
    expect(a?.limite).toBe(3000);
    expect(a?.valor).toBeGreaterThan(3999);
    comNotas(s, { 'incendio.fuga.distanciaMax': 35000 });
    expect(codigos(s)).not.toContain('rota_acima_da_distancia');
  });

  it('rota_estreita pela nota da largura mínima', () => {
    const s = casaComSaida([[2500, 1000], [2500, 7000]], false);
    expect(codigos(s)).not.toContain('rota_estreita');
    comNotas(s, { 'incendio.fuga.larguraMinRota': 6000 });
    const a = verificarRotasDeFuga(s.project, 'lv_0').find((x) => x.codigo === 'rota_estreita');
    expect(a?.valor).toBeGreaterThan(4800);
    expect(a?.valor).toBeLessThan(5100);
  });

  it('rota_atravessa_parede e rota_sem_saida', () => {
    const s = casaComSaida([[2000, 2000], [8000, 2000]], false);
    expect(codigos(s)).toEqual(expect.arrayContaining(['rota_atravessa_parede', 'rota_sem_saida']));
  });

  it('saida_sem_placa some com uma placa de saída a menos de 2 m da porta', () => {
    const s = casaComSaida(undefined, true, [familiaPlacaTeste('fam_inc_placa_saida')]);
    const centro = portasDoNivel(s.project, 'lv_0')[0]!.centro;
    comComponentes(s, [componenteDeTeste('pl', 'fam_inc_placa_saida', centro.x + 0.5, centro.y)]);
    expect(codigos(s)).not.toContain('saida_sem_placa');
  });

  it('só olha as rotas do nível e nunca lança', () => {
    expect(verificarRotasDeFuga(casaComSaida().project, 'outro_nivel')).toEqual([]);
    expect(() => verificarRotasDeFuga(casaDeTresComodos().project, 'lv_0')).not.toThrow();
  });
});
