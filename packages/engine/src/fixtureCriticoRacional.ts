import type { Command, Id, Project } from '@hestia/model';
import { ambiente, EXT, INT, janela, montar, parede, porta } from './fixtureCriticoRuim.ts';

/**
 * Duas casas com o mesmo programa (sala, cozinha, quarto e banho no térreo; quartos, suíte e banho no sobrado), 10 × 8 m, para
 * provar as regras de RACIONALIDADE da planta:
 *  racional: poucos alinhamentos (4 horizontais e 3 verticais por pavimento), um recuo de fachada de verdade (0,60 m) e as
 *            paredes do sobrado caem exatamente sobre as do térreo;
 *  aleatória: o mesmo programa "desenhado à mão": dentes de 7 a 12 cm na fachada e na parede divisória, alinhamentos demais e
 *            paredes do sobrado soltas (0,30 a 0,35 m fora de qualquer parede de baixo).
 */
export const ESPERADO_RACIONAL = ['rac.eixos_excesso', 'rac.dentes', 'rac.apoio_pavimentos'] as const;

const T = 'lv_0';
const S = 'lv_1';

type Pt = [number, number];
interface Muro {
  id: string;
  a: Pt;
  b: Pt;
  ext?: boolean;
}

function monta(c: Command[], lv: Id, pre: string, muros: Muro[], vaos: Array<['porta' | 'janela', string, string, Pt, string?, boolean?]>, salas: Array<[string, string, number, number]>): void {
  const por = new Map(muros.map((m) => [m.id, m]));
  for (const m of muros) c.push(parede(`${pre}-${m.id}`, lv, m.a, m.b, m.ext ? EXT : INT));
  for (const [tipo, id, host, p, tid, mao] of vaos) {
    const m = por.get(host)!;
    const offset = Math.hypot(p[0] - m.a[0], p[1] - m.a[1]);
    c.push(tipo === 'porta' ? porta(`${pre}-${id}`, `${pre}-${host}`, tid ?? 'ot_p80', offset, mao ? { flipHand: true } : {}) : janela(`${pre}-${id}`, `${pre}-${host}`, tid ?? 'ot_j240', offset));
  }
  for (const [id, nome, x, y] of salas) c.push(ambiente(`${pre}-${id}`, lv, nome, x, y));
}

/** Casa racional: eixos y = 0, 4, 4,5, 8 (+ recuo 0,6) e x = 0, 6, 10. */
export function racionalCritico(): Project {
  const c: Command[] = [];
  const perim: Muro[] = [
    { id: 'S1', a: [0, 0], b: [4, 0], ext: true },
    { id: 'Jg', a: [4, 0], b: [4, 0.6], ext: true },
    { id: 'S2', a: [4, 0.6], b: [10, 0.6], ext: true },
    { id: 'E', a: [10, 0.6], b: [10, 8], ext: true },
    { id: 'N', a: [10, 8], b: [0, 8], ext: true },
    { id: 'W', a: [0, 8], b: [0, 0], ext: true },
  ];
  const inter: Muro[] = [
    { id: 'V1', a: [6, 0.6], b: [6, 8] },
    { id: 'H1', a: [0, 4.5], b: [6, 4.5] },
    { id: 'H2', a: [6, 5.8], b: [10, 5.8] },
  ];
  monta(c, T, 'RT', [...perim, ...inter], [
    ['porta', 'pRua', 'S1', [3.2, 0], 'ot_p90', true],
    ['janela', 'jS1', 'S1', [1, 0]],
    ['porta', 'pCoz', 'H1', [3, 4.5]],
    ['porta', 'pQ', 'V1', [6, 2.5]],
    ['porta', 'pBan', 'H2', [8, 5.8]],
    ['janela', 'jS', 'S2', [8, 0.6]],
    ['janela', 'jO1', 'W', [0, 2]],
    ['janela', 'jO2', 'W', [0, 6.5]],
    ['janela', 'jN1', 'N', [8, 8], 'ot_j120'],
    ['janela', 'jN2', 'N', [3, 8]],
  ], [['sala', 'Sala', 3, 2], ['coz', 'Cozinha', 3, 6.5], ['q', 'Quarto', 8, 3], ['ban', 'Banho', 8, 7]]);
  monta(c, S, 'RS', [...perim, ...inter], [
    ['porta', 'pSu', 'H1', [3, 4.5]],
    ['janela', 'jS1', 'S1', [1, 0]],
    ['porta', 'pQ2', 'V1', [6, 2.5]],
    ['porta', 'pBan', 'H2', [8, 5.8]],
    ['janela', 'jS', 'S2', [8, 0.6]],
    ['janela', 'jO1', 'W', [0, 2]],
    ['janela', 'jO2', 'W', [0, 6.5]],
    ['janela', 'jN1', 'N', [8, 8], 'ot_j120'],
    ['janela', 'jN2', 'N', [3, 8]],
  ], [['q1', 'Sala íntima', 3, 2], ['su', 'Suíte', 3, 6.5], ['q2', 'Quarto 2', 8, 3], ['ban', 'Banho', 8, 7]]);
  return montar(c, 'Casa racional (teste do crítico)');
}

/** Casa aleatória: o mesmo programa com dentes de 7 a 12 cm, alinhamentos demais e paredes de cima soltas. */
export function aleatoriaCritico(): Project {
  const c: Command[] = [];
  const perim: Muro[] = [
    { id: 'S1', a: [0, 0], b: [4, 0], ext: true },
    { id: 'Jg', a: [4, 0], b: [4, 0.07], ext: true },
    { id: 'S2', a: [4, 0.07], b: [10, 0.07], ext: true },
    { id: 'E', a: [10, 0.07], b: [10, 8.12], ext: true },
    { id: 'N2', a: [10, 8.12], b: [5, 8.12], ext: true },
    { id: 'Jn', a: [5, 8.12], b: [5, 8], ext: true },
    { id: 'N1', a: [5, 8], b: [0, 8], ext: true },
    { id: 'W', a: [0, 8], b: [0, 0], ext: true },
  ];
  monta(c, T, 'AT', [
    ...perim,
    { id: 'V1a', a: [6, 0.07], b: [6, 4.5] },
    { id: 'V1b', a: [6.08, 4.5], b: [6.08, 8.12] },
    { id: 'H1', a: [0, 4.5], b: [6.08, 4.5] },
    { id: 'H2', a: [6, 4], b: [10, 4] },
  ], [
    ['porta', 'pRua', 'S1', [3.2, 0], 'ot_p90', true],
    ['janela', 'jS1', 'S1', [1, 0]],
    ['porta', 'pCoz', 'H1', [3, 4.5]],
    ['porta', 'pQ', 'V1a', [6, 2.5], undefined, true],
    ['porta', 'pBan', 'H2', [8, 4]],
    ['janela', 'jS', 'S2', [8, 0.07]],
    ['janela', 'jO1', 'W', [0, 2]],
    ['janela', 'jO2', 'W', [0, 6.5]],
    ['janela', 'jN1', 'N2', [8, 8.12], 'ot_j120'],
    ['janela', 'jN2', 'N1', [3, 8]],
  ], [['sala', 'Sala', 3, 2], ['coz', 'Cozinha', 3, 6.5], ['q', 'Quarto', 8, 2.3], ['ban', 'Banho', 8, 6]]);
  monta(c, S, 'AS', [
    ...perim,
    { id: 'V1', a: [6.35, 0.07], b: [6.35, 8.12] },
    { id: 'H1', a: [0, 4.2], b: [6.35, 4.2] },
    { id: 'H2', a: [6.35, 3.9], b: [10, 3.9] },
  ], [
    ['porta', 'pSu', 'H1', [3, 4.2]],
    ['janela', 'jS1', 'S1', [1, 0]],
    ['porta', 'pQ2', 'V1', [6.35, 2.5], undefined, true],
    ['porta', 'pBan', 'H2', [8, 3.9]],
    ['janela', 'jS', 'S2', [8, 0.07]],
    ['janela', 'jO1', 'W', [0, 2]],
    ['janela', 'jO2', 'W', [0, 6.5]],
    ['janela', 'jN1', 'N2', [8, 8.12], 'ot_j120'],
    ['janela', 'jN2', 'N1', [3, 8]],
  ], [['q1', 'Sala íntima', 3, 2], ['su', 'Suíte', 3, 6.5], ['q2', 'Quarto 2', 8, 2.3], ['ban', 'Banho', 8, 6]]);
  return montar(c, 'Casa aleatória (teste do crítico)');
}
