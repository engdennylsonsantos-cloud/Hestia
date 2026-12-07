import { describe, expect, it } from 'vitest';
import { amb, movel, paredeReta, planta, portaNaParede } from './fabrica.ts';
import { PERFIL_PADRAO } from './perfis.ts';
import type { Ambiente, AberturaAnalisavel, MovelResumo, ParedeResumo, PlantaAnalisavel, Regra } from './tipos.ts';
import { PORTA_ALINHAMENTO, PORTA_ARCOS, PORTA_BANHO_PEQUENO, PORTA_CABECEIRA, PORTA_CANTO, PORTA_DOBRADICA, PORTA_VISTA_DIRETA } from './regras/index.ts';

const roda = (r: Regra, p: PlantaAnalisavel) => (r.aplica({ planta: p, perfil: PERFIL_PADRAO }) ? r.verifica({ planta: p, perfil: PERFIL_PADRAO }) : []);
const com = (a: Ambiente, portas: AberturaAnalisavel[]): Ambiente => ({ ...a, aberturaIds: portas.map((p) => p.id) });
const um = (ambientes: Ambiente[], paredes: ParedeResumo[], aberturas: AberturaAnalisavel[], moveis: MovelResumo[] = []) => planta([{ ambientes, paredes, aberturas, moveis }]);

/** Sala 4 × 3 com a parede sul (a→b, o ambiente fica à esquerda) e as laterais. */
const caixa = [paredeReta('s', [0, 0], [4, 0]), paredeReta('o', [0, 0], [0, 3]), paredeReta('l', [4, 0], [4, 3])];

describe('porta.canto', () => {
  const sala = amb('q', 'quarto', [0, 0, 4, 3]);
  it('vão a 0,05 m do canto: importante, com deslocamento medido e estruturado', () => {
    const p = portaNaParede('d', caixa[0]!, 0.5, 'q', 'exterior', { largura: 0.8 });
    const r = roda(PORTA_CANTO, um([sala], caixa, [p]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.medido).toBeCloseTo(0.05, 2);
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'mover_abertura', elementoId: 'd', parametros: { deslocamento: 0.1 } });
    expect(r[0]!.mensagem).toContain('0,05 m');
  });
  it('batente de 0,15 m passa; do lado de b a sugestão tem o sinal oposto', () => {
    expect(roda(PORTA_CANTO, um([sala], caixa, [portaNaParede('d', caixa[0]!, 0.6, 'q', 'exterior')]))).toHaveLength(0);
    const r = roda(PORTA_CANTO, um([sala], caixa, [portaNaParede('d', caixa[0]!, 3.5, 'q', 'exterior')]));
    expect((r[0]!.sugestaoEstruturada!.parametros as { deslocamento: number }).deslocamento).toBeCloseTo(-0.1, 2);
  });
  it('porta no meio de parede curta (dois trechos de 0,50 m): observação; reduzir a largura quando não cabe nos dois lados', () => {
    const curta = [paredeReta('s', [0, 0], [1.9, 0]), paredeReta('o', [0, 0], [0, 3]), paredeReta('l', [1.9, 0], [1.9, 3])];
    const r = roda(PORTA_CANTO, um([amb('q', 'quarto', [0, 0, 1.9, 3])], curta, [portaNaParede('d', curta[0]!, 0.95, 'q', 'exterior')]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.sugestaoEstruturada!.parametros).toMatchObject({ deslocamento: 0.35 });
    // um trecho de 0,30 m com o outro de 2,8 m é uma porta normal junto ao canto
    expect(roda(PORTA_CANTO, um([sala], caixa, [portaNaParede('d', caixa[0]!, 0.75, 'q', 'exterior')]))).toHaveLength(0);
    const apertada = [paredeReta('s', [0, 0], [1.1, 0]), paredeReta('o', [0, 0], [0, 3]), paredeReta('l', [1.1, 0], [1.1, 3])];
    const r2 = roda(PORTA_CANTO, um([amb('q', 'quarto', [0, 0, 1.1, 3])], apertada, [portaNaParede('d', apertada[0]!, 0.55, 'q', 'exterior', { largura: 0.9 })]));
    expect(r2[0]!.sugestaoEstruturada!.acao).toBe('reduzir_largura');
  });
});

describe('porta.dobradica', () => {
  const sala = amb('q', 'quarto', [0, 0, 4, 3]);
  const paredes = [paredeReta('s', [0, 0], [4, 0]), paredeReta('o', [0, 0], [0, 3])];
  it('dobradiça longe da parede próxima: a folha abre para o meio; inverter resolve', () => {
    const r = roda(PORTA_DOBRADICA, um([sala], paredes, [portaNaParede('d', paredes[0]!, 1, 'q', 'exterior', { flipHand: true })]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'inverter_dobradica', elementoId: 'd' });
    expect(roda(PORTA_DOBRADICA, um([sala], paredes, [portaNaParede('d', paredes[0]!, 1, 'q', 'exterior')]))).toHaveLength(0);
  });
  it('diferença de 0,35 m entre as folgas é observação; abaixo de 0,15 m não é achado', () => {
    const lateral = (x: number) => [...paredes, paredeReta('l', [x, 0], [x, 3])];
    const r = roda(PORTA_DOBRADICA, um([sala], lateral(2.35), [portaNaParede('d', paredes[0]!, 1, 'q', 'exterior', { flipHand: true })]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.medido).toBeCloseTo(0.9, 2);
    expect(r[0]!.recomendado).toBeCloseTo(0.55, 2);
    expect(roda(PORTA_DOBRADICA, um([sala], lateral(1.95), [portaNaParede('d', paredes[0]!, 1, 'q', 'exterior', { flipHand: true })]))).toHaveLength(0);
  });
  it('folha para fora do ambiente conta a parede do lado da folha', () => {
    const r = roda(PORTA_DOBRADICA, um([sala], paredes, [portaNaParede('d', paredes[0]!, 1, 'exterior', 'q', { giraPara: 'esquerda' })]));
    // a folha gira para o exterior (sem parede perpendicular daquele lado): nada a medir
    expect(r).toHaveLength(0);
  });
});

describe('porta.arcos_cruzados', () => {
  const sala = amb('q', 'sala', [0, 0, 3, 3]);
  const s = paredeReta('s', [0, 0], [3, 0]);
  const o = paredeReta('o', [0, 3], [0, 0]);
  it('portas de cantos vizinhos que se chocam: grave, e a correção testada é inverter o sentido', () => {
    const A = portaNaParede('A', s, 0.6, 'q', 'exterior');
    const B = portaNaParede('B', o, 2.4, 'q', 'exterior');
    const r = roda(PORTA_ARCOS, um([sala], [s, o], [A, B]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('grave');
    expect(r[0]!.sugestaoEstruturada!.acao).toBe('inverter_sentido');
  });
  it('arcos que só se tocam (folga 0,02 m): importante; afastados: nada', () => {
    const A = portaNaParede('A', s, 0.6, 'q', 'exterior', { flipHand: true });
    const B = portaNaParede('B', s, 1.42, 'q', 'exterior');
    const r = roda(PORTA_ARCOS, um([sala], [s], [A, B]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(roda(PORTA_ARCOS, um([sala], [s], [A, portaNaParede('B', s, 2.3, 'q', 'exterior')]))).toHaveLength(0);
  });
});

describe('porta.banho_pequeno_sentido', () => {
  const banho = amb('b', 'banho', [0, 0, 1.2, 1.8]);
  const parede = paredeReta('s', [0, 0], [1.2, 0]);
  const vaso = movel('v', 'vaso_sanitario', [0.45, 1.3, 0.75, 1.8], 'b');
  it('porta abrindo para dentro sobre o vaso: importante; inverter o sentido', () => {
    const r = roda(PORTA_BANHO_PEQUENO, um([banho], [parede], [portaNaParede('d', parede, 0.6, 'b', 'exterior', { largura: 0.8 })], [vaso]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'inverter_sentido', elementoId: 'd' });
  });
  it('porta para fora, de correr, ou banho de 3,6 m²: sem achado', () => {
    expect(roda(PORTA_BANHO_PEQUENO, um([banho], [parede], [portaNaParede('d', parede, 0.6, 'exterior', 'b', { largura: 0.8 })], [vaso]))).toHaveLength(0);
    expect(roda(PORTA_BANHO_PEQUENO, um([banho], [parede], [portaNaParede('d', parede, 0.6, 'b', 'exterior', { giraPara: null })], [vaso]))).toHaveLength(0);
    const grande = amb('b', 'banho', [0, 0, 2, 1.8]);
    expect(roda(PORTA_BANHO_PEQUENO, um([grande], [parede], [portaNaParede('d', parede, 0.6, 'b', 'exterior', { largura: 0.8 })], [vaso]))).toHaveLength(0);
  });
});

describe('porta.alinhamento', () => {
  const corredor = amb('c', 'circulacao', [0, 1, 6, 2.2]);
  const sul = paredeReta('s', [0, 1], [6, 1]);
  const norte = paredeReta('n', [6, 2.2], [0, 2.2]);
  const monta = (xB: number) => {
    const A = portaNaParede('A', sul, 2, 'c', 'q1');
    const B = portaNaParede('B', norte, 6 - xB, 'c', 'q2');
    return um([com(corredor, [A, B])], [sul, norte], [A, B]);
  };
  it('eixos a 0,15 m: observação com deslocamento até o eixo da outra', () => {
    const r = roda(PORTA_ALINHAMENTO, monta(2.15));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.medido).toBeCloseTo(0.15, 2);
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'mover_abertura', elementoId: 'B' });
  });
  it('alinhadas (0) ou claramente afastadas (0,6 m): nada', () => {
    expect(roda(PORTA_ALINHAMENTO, monta(2))).toHaveLength(0);
    expect(roda(PORTA_ALINHAMENTO, monta(2.6))).toHaveLength(0);
  });
});

describe('porta.cabeceira', () => {
  const q = amb('q', 'quarto', [0, 0, 3, 2.6]);
  const ps = [paredeReta('s', [0, 0], [3, 0]), paredeReta('n', [3, 2.6], [0, 2.6]), paredeReta('l', [3, 0], [3, 2.6]), paredeReta('o', [0, 2.6], [0, 0])];
  const quatro = (pos: [number, number, number, number]) => ps.map((w, i) => portaNaParede(`d${i}`, w, pos[i]!, 'q', 'exterior'));
  it('portas no meio de todas as paredes: importante, sugere mover uma para o canto', () => {
    const pts = quatro([1.5, 1.5, 1.3, 1.3]);
    const r = roda(PORTA_CABECEIRA, um([com(q, pts)], ps, pts));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.medido!).toBeLessThan(1.4);
    expect(r[0]!.sugestaoEstruturada!.acao).toBe('mover_abertura');
  });
  it('as mesmas portas junto aos cantos liberam o trecho', () => {
    const pts = quatro([0.6, 2.4, 0.5, 2.1]);
    expect(roda(PORTA_CABECEIRA, um([com(q, pts)], ps, pts))).toHaveLength(0);
  });
});

describe('porta.vista_direta', () => {
  const sala = amb('s', 'sala', [0, 0, 4, 3]);
  const banho = amb('b', 'banho', [0, 3, 1.5, 5.2]);
  const parede = paredeReta('w', [1.5, 3], [0, 3]);
  const porta = (): AberturaAnalisavel => portaNaParede('d', parede, 0.75, 's', 'b');
  it('vaso em linha com a porta: observação com o deslocamento que tira da linha', () => {
    const r = roda(PORTA_VISTA_DIRETA, um([sala, banho], [parede], [porta()], [movel('v', 'vaso_sanitario', [0.55, 4.7, 0.95, 5.2], 'b')]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.medido).toBeCloseTo(1.63, 1);
    expect(r[0]!.sugestaoEstruturada!.acao).toBe('mover_abertura');
  });
  it('vaso fora da linha de visão: nada; cama de quarto também conta', () => {
    expect(roda(PORTA_VISTA_DIRETA, um([sala, banho], [parede], [porta()], [movel('v', 'vaso_sanitario', [1.1, 4.7, 1.45, 5.2], 'b')]))).toHaveLength(0);
    const quarto = amb('b', 'quarto', [0, 3, 3, 6]);
    const r = roda(PORTA_VISTA_DIRETA, um([sala, quarto], [parede], [porta()], [movel('c', 'cama', [0.2, 4.5, 1.6, 6], 'b')]));
    expect(r).toHaveLength(1);
  });
});
