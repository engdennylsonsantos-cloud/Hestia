import { makeStair, type Command, type Id, type Project } from '@hestia/model';
import { ambiente, INT, janela, montar, parede, perimetro, porta, tipoVao } from './fixtureCriticoRuim.ts';

/**
 * Prédio de 10 pavimentos para provar o crítico em edifício de apartamentos: 20 × 13 m, hall comum central (3 m) com a escada
 * e QUATRO apartamentos por andar, cada um FECHADO e com porta de entrada para o hall comum. Planta de cada apartamento
 * (coordenadas locais, a origem no canto externo): faixa externa com dormitório, cozinha e banho; faixa interna com sala e a
 * entrada da unidade. O desenho é espelhado para os quatro cantos.
 *
 * Defeito plantado: no último pavimento o apartamento nordeste NÃO tem porta de entrada para o hall comum.
 */
export const ESPERADO_PREDIO = ['priv.unidade_sem_acesso_comum'] as const;

const W = 20;
const D = 13;
const N = 10;
const H = 2.8;
const lv = (i: number): Id => `lv_${i}`;

interface Muro {
  a: [number, number];
  b: [number, number];
}

const UNIDADES = [
  { sufixo: 'SO', mx: 1, my: 1 },
  { sufixo: 'SL', mx: -1, my: 1 },
  { sufixo: 'NO', mx: 1, my: -1 },
  { sufixo: 'NL', mx: -1, my: -1 },
] as const;

function pavimento(c: Command[], i: number, comDefeito: boolean): void {
  const nivel = lv(i);
  const pre = `P${i}`;
  const muros = new Map<Id, Muro>();
  const par = (id: Id, a: [number, number], b: [number, number], tipo = INT): void => {
    muros.set(id, { a, b });
    c.push(parede(id, nivel, a, b, tipo));
  };
  // perímetro (mesma convenção de perimetro(): S corre de x = W a 0, O de y = 0 a D, N de x = 0 a W, L de y = D a 0)
  c.push(...perimetro(nivel, pre, W, D));
  muros.set(`${pre}-S`, { a: [W, 0], b: [0, 0] });
  muros.set(`${pre}-O`, { a: [0, 0], b: [0, D] });
  muros.set(`${pre}-N`, { a: [0, D], b: [W, D] });
  muros.set(`${pre}-L`, { a: [W, D], b: [W, 0] });
  par(`${pre}-H1`, [8.5, 0], [8.5, D]);
  par(`${pre}-H2`, [11.5, 0], [11.5, D]);
  par(`${pre}-D1`, [0, 6.5], [8.5, 6.5]);
  par(`${pre}-D2`, [11.5, 6.5], [W, 6.5]);

  const vao = (tipo: 'porta' | 'janela', id: Id, tipoId: Id, host: Id, p: [number, number]): void => {
    const m = muros.get(host)!;
    const offset = Math.hypot(p[0] - m.a[0], p[1] - m.a[1]);
    c.push(tipo === 'porta' ? porta(id, host, tipoId, offset) : janela(id, host, tipoId, offset));
  };

  UNIDADES.forEach((u, k) => {
    const M = (x: number, y: number): [number, number] => [u.mx > 0 ? x : W - x, u.my > 0 ? y : D - y];
    const id = (s: string): Id => `${pre}-${u.sufixo}-${s}`;
    const num = `${i + 1}0${k + 1}`;
    par(id('W1'), M(3.9, 0), M(3.9, 3.3));
    par(id('W2'), M(6.7, 0), M(6.7, 3.3));
    par(id('W3'), M(0, 3.3), M(8.5, 3.3));
    par(id('W4'), M(6.7, 3.3), M(6.7, 6.5));
    const fachada = `${pre}-${u.my > 0 ? 'S' : 'N'}`;
    const lateral = `${pre}-${u.mx > 0 ? 'O' : 'L'}`;
    const hall = `${pre}-${u.mx > 0 ? 'H1' : 'H2'}`;
    vao('porta', id('pD'), 'ot_p80', id('W3'), M(1.5, 3.3));
    vao('porta', id('vC'), 'ot_vao140', id('W3'), M(4.8, 3.3));
    vao('porta', id('pB'), 'ot_p80', id('W3'), M(7.6, 3.3));
    vao('porta', id('pE'), 'ot_p90', id('W4'), M(6.7, 4.95));
    if (!(comDefeito && k === 3)) vao('porta', id('pEnt'), 'ot_p90', hall, M(8.5, 5));
    vao('janela', id('jD'), 'ot_j200', fachada, M(1.95, 0));
    vao('janela', id('jC'), 'ot_j120', fachada, M(5.3, 0));
    vao('janela', id('jB'), 'ot_jg90', fachada, M(7.6, 0));
    vao('janela', id('jS'), 'ot_j240', lateral, M(0, 4.95));
    c.push(
      ambiente(id('rD'), nivel, `Dormitório ${num}`, ...M(1.95, 1.7)),
      ambiente(id('rC'), nivel, `Cozinha ${num}`, ...M(5.3, 1.7)),
      ambiente(id('rB'), nivel, `Banho ${num}`, ...M(7.6, 1.7)),
      ambiente(id('rS'), nivel, `Sala de estar ${num}`, ...M(3.3, 4.95)),
      ambiente(id('rE'), nivel, `Entrada da unidade ${num}`, ...M(7.6, 5.2)),
    );
  });

  // hall comum: porta de rua no térreo, janelas nas duas pontas nos demais
  if (i === 0) vao('porta', `${pre}-pRua`, 'ot_p160', `${pre}-S`, [10, 0]);
  else vao('janela', `${pre}-jHS`, 'ot_j120', `${pre}-S`, [10, 0]);
  vao('janela', `${pre}-jHN`, 'ot_j120', `${pre}-N`, [10, D]);
  c.push(ambiente(`${pre}-hall`, nivel, `Hall comum ${i + 1}º pavimento`, 10, 2));

  // escada de 1,10 m no hall: 16 espelhos de 17,5 cm e piso de 28 cm
  if (i < N - 1) {
    const n = 16;
    const y = (k: number): number => 4.4 + k * 0.28;
    c.push({
      type: 'addStair',
      stair: makeStair({
        id: `${pre}-ESC`,
        typeId: 'stt_monolitica',
        levelId: nivel,
        components: [
          {
            id: `${pre}-ESC-lance`,
            kind: 'run',
            boundaryLeft: [{ a: { x: 10.55, y: y(0) }, b: { x: 10.55, y: y(n - 1) }, sag: 0 }],
            boundaryRight: [{ a: { x: 9.45, y: y(0) }, b: { x: 9.45, y: y(n - 1) }, sag: 0 }],
            risers: Array.from({ length: n }, (_, k) => ({ a: { x: 10.55, y: y(k) }, b: { x: 9.45, y: y(k) }, sag: 0 })),
            path: [],
            generatedBy: 'straight',
          },
        ],
        openingMode: 'none',
      }),
    });
  }
}

export function predioCritico(): Project {
  const c: Command[] = [{ type: 'upsertOpeningType', openingType: tipoVao('ot_vao140', 1.4) }];
  for (let i = 0; i < N; i++) {
    c.push({ type: 'upsertLevel', level: { id: lv(i), name: i === 0 ? 'Térreo' : `${i + 1}º pavimento`, elevation: i * H, viewRange: { top: 2.3, cut: 1.2, bottom: 0, depth: 0, direction: 'down' } } });
  }
  for (let i = 0; i < N; i++) pavimento(c, i, i === N - 1);
  return montar(c, 'Prédio de apartamentos (teste do crítico)');
}

