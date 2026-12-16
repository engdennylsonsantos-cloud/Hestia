import { makeGuardaCorpo, makeStair, type Command, type Id, type Project } from '@hestia/model';
import { ambiente, EXT, INT, janela, montar, parede, porta } from './fixtureCriticoRuim.ts';

/**
 * Três sobrados de 8 × 10 m lado a lado para provar as regras de chegada e saída de escada (um quadradinho por casa, escadas
 * de 17 espelhos de 17,6 cm e piso de 28 cm):
 *  A (ruim): a escada NASCE a 0,50 m da parede sul e CHEGA a 0,52 m da porta de um quarto (sai-se da escada direto na porta);
 *            vão da laje sem guarda-corpo;
 *  B (boa): patamar de 1,08 m no pé e de 1,3 m na chegada, portas longe, chegada num hall, guarda-corpo nos dois lados;
 *  C (pior): a escada chega DENTRO do quarto; uma porta de closet tem a frente sobre o vão, a porta do banho abre dentro do
 *            patamar de chegada; sem guarda-corpo; patamar do pé de 0,88 m.
 */
export const ESPERADO_ESCADAS = [
  'vert.escada_patamar',
  'vert.porta_junto_escada',
  'vert.porta_frente_escada',
  'vert.porta_arco_escada',
  'vert.chegada_escada',
  'vert.escada_sem_guarda',
] as const;

const T = 'lv_0';
const S = 'lv_1';
const H = 10;
const W = 8;
const N = 17;
const PISO = 0.28;

type Pt = [number, number];

/** Paredes e vãos de uma casa: a posição do vão é dada em coordenadas do mundo e convertida em offset da parede hospedeira. */
function ferramentas(c: Command[], x0: number) {
  const muros = new Map<string, { a: Pt; b: Pt }>();
  const par = (lv: Id, id: string, a: Pt, b: Pt, tipo = INT): void => {
    muros.set(id, { a, b });
    c.push(parede(id, lv, a, b, tipo));
  };
  return {
    par,
    caixa(lv: Id, pre: string): void {
      par(lv, `${pre}-S`, [x0 + W, 0], [x0, 0], EXT);
      par(lv, `${pre}-O`, [x0, 0], [x0, H], EXT);
      par(lv, `${pre}-N`, [x0, H], [x0 + W, H], EXT);
      par(lv, `${pre}-L`, [x0 + W, H], [x0 + W, 0], EXT);
    },
    vao(tipo: 'porta' | 'janela', id: string, tid: Id, host: string, p: Pt, extra: Parameters<typeof porta>[4] = {}): void {
      const m = muros.get(host)!;
      const offset = Math.hypot(p[0] - m.a[0], p[1] - m.a[1]);
      c.push(tipo === 'porta' ? porta(id, host, tid, offset, extra) : janela(id, host, tid, offset));
    },
  };
}

/** Térreo igual nas três casas: sala única com a escada, porta de rua e janelas. */
function terreo(c: Command[], k: string, x0: number): ReturnType<typeof ferramentas> {
  const f = ferramentas(c, x0);
  f.caixa(T, `${k}T`);
  f.vao('porta', `${k}T-pRua`, 'ot_p90', `${k}T-L`, [x0 + W, 7]);
  for (const y of [3, 7]) f.vao('janela', `${k}T-jO${y}`, 'ot_j240', `${k}T-O`, [x0, y]);
  for (const x of [2, 6]) f.vao('janela', `${k}T-jN${x}`, 'ot_j240', `${k}T-N`, [x0 + x, H]);
  f.vao('janela', `${k}T-jS`, 'ot_j240', `${k}T-S`, [x0 + 6.5, 0]);
  c.push(ambiente(`${k}T-sala`, T, `Sala ${k}`, x0 + 6.5, 8.5));
  return f;
}

/** Escada reta subindo para +y (17 espelhos): `x` é o eixo, `w` a largura e `y0` o pé. */
function escada(c: Command[], id: string, x: number, w: number, y0: number): void {
  const y = (i: number): number => y0 + i * PISO;
  c.push({
    type: 'addStair',
    stair: makeStair({
      id,
      typeId: 'stt_monolitica',
      levelId: T,
      components: [
        {
          id: `${id}-lance`,
          kind: 'run',
          boundaryLeft: [{ a: { x: x + w / 2, y: y(0) }, b: { x: x + w / 2, y: y(N - 1) }, sag: 0 }],
          boundaryRight: [{ a: { x: x - w / 2, y: y(0) }, b: { x: x - w / 2, y: y(N - 1) }, sag: 0 }],
          risers: Array.from({ length: N }, (_, i) => ({ a: { x: x + w / 2, y: y(i) }, b: { x: x - w / 2, y: y(i) }, sag: 0 })),
          path: [],
          generatedBy: 'straight',
        },
      ],
      openingMode: 'full',
    }),
  });
}

export function escadasCritico(): Project {
  const c: Command[] = [];

  // ── A (ruim): pé a 0,50 m da parede e chegada a 0,52 m da porta de um quarto ──
  terreo(c, 'A', 0);
  escada(c, 'ES-A', 3, 1, 0.5);
  {
    const f = ferramentas(c, 0);
    f.caixa(S, 'AS');
    f.par(S, 'AS-p', [0, 5.5], [8, 5.5]);
    f.par(S, 'AS-q', [4, 5.5], [4, H]);
    f.vao('porta', 'AS-pQ1', 'ot_p80', 'AS-p', [3, 5.5]);
    f.vao('porta', 'AS-pQ2', 'ot_p80', 'AS-p', [6, 5.5]);
    for (const x of [2, 6]) f.vao('janela', `AS-jS${x}`, 'ot_j240', 'AS-S', [x, 0]);
    f.vao('janela', 'AS-jO', 'ot_j240', 'AS-O', [0, 2.5]);
    f.vao('janela', 'AS-jQ1', 'ot_j240', 'AS-N', [2, H]);
    f.vao('janela', 'AS-jQ2', 'ot_j240', 'AS-N', [6, H]);
    c.push(ambiente('AS-hall', S, 'Hall A', 5.5, 2.7), ambiente('AS-q1', S, 'Quarto A1', 2, 7.8), ambiente('AS-q2', S, 'Quarto A2', 6, 7.8));
  }

  // ── B (boa): patamar de 1,08 m no pé, de 1,3 m na chegada, portas longe, guarda-corpo ──
  terreo(c, 'B', 10);
  escada(c, 'ES-B', 14, 0.9, 1.2);
  c.push({
    type: 'addGuardaCorpo',
    guardaCorpo: makeGuardaCorpo({
      id: 'GC-B',
      levelId: T,
      typeId: 'gct_balaustres',
      hospedeiro: { tipo: 'escada', escadaId: 'ES-B', lados: { esquerdo: { lance: true, patamar: true }, direito: { lance: true, patamar: true } }, posicaoBase: 'degrau' },
    }),
  });
  {
    const f = ferramentas(c, 10);
    f.caixa(S, 'BS');
    f.par(S, 'BS-p', [10, 7], [18, 7]);
    f.par(S, 'BS-q', [14, 7], [14, H]);
    f.vao('porta', 'BS-pQ1', 'ot_p80', 'BS-p', [11.5, 7]);
    f.vao('porta', 'BS-pQ2', 'ot_p80', 'BS-p', [16.5, 7]);
    for (const x of [12, 16]) f.vao('janela', `BS-jS${x}`, 'ot_j240', 'BS-S', [x, 0]);
    f.vao('janela', 'BS-jO', 'ot_j240', 'BS-O', [10, 3]);
    f.vao('janela', 'BS-jQ1', 'ot_j240', 'BS-N', [12, H]);
    f.vao('janela', 'BS-jQ2', 'ot_j240', 'BS-N', [16, H]);
    c.push(ambiente('BS-hall', S, 'Hall B', 14, 3), ambiente('BS-q1', S, 'Quarto B1', 12, 8.5), ambiente('BS-q2', S, 'Quarto B2', 16, 8.5));
  }

  // ── C (pior): a escada chega dentro do quarto; porta de closet de frente para o vão; porta do banho abre no patamar ──
  terreo(c, 'C', 20);
  escada(c, 'ES-C', 24, 1, 1);
  {
    const f = ferramentas(c, 20);
    f.caixa(S, 'CS');
    f.par(S, 'CS-w', [23, 0], [23, H]);
    f.par(S, 'CS-h', [20, 5.5], [23, 5.5]);
    f.vao('porta', 'CS-dCl', 'ot_p80', 'CS-w', [23, 3]);
    f.vao('porta', 'CS-dBa', 'ot_p80', 'CS-w', [23, 6.4], { flipFacing: true });
    f.vao('janela', 'CS-jCl', 'ot_j120', 'CS-O', [20, 3]);
    f.vao('janela', 'CS-jBa', 'ot_j120', 'CS-O', [20, 7.5]);
    f.vao('janela', 'CS-jQ1', 'ot_j240', 'CS-L', [28, 3]);
    f.vao('janela', 'CS-jQ2', 'ot_j240', 'CS-L', [28, 7]);
    f.vao('janela', 'CS-jQ3', 'ot_j240', 'CS-N', [25, H]);
    c.push(ambiente('CS-cl', S, 'Closet C', 21.5, 2.7), ambiente('CS-ba', S, 'Banho C', 21.5, 7.7), ambiente('CS-q', S, 'Quarto C', 25.5, 5));
  }
  return montar(c, 'Escadas (teste do crítico)');
}
