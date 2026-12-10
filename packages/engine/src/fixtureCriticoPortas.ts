import { familiaDaBiblioteca, type Command, type Id, type Project } from '@hestia/model';
import { ambiente, INT, janela, montar, parede, perimetro, porta } from './fixtureCriticoRuim.ts';

/**
 * Casinhas de prova das regras de PORTA (térreo, 0,8 m de vão, paredes externas de 19 cm e internas de 9 cm). Cada coluna
 * é uma regra; a linha de cima é o defeito e a de baixo a correção que o crítico sugere (mesmo cômodo, só a porta muda):
 *  coluna 1, porta.canto: vão a 5,5 cm do canto / a 15,5 cm (batente);
 *  coluna 2, porta.dobradica: dobradiça longe da parede mais próxima / junto dela;
 *  coluna 3, porta.arcos_cruzados: duas portas de cantos vizinhos abrindo para dentro (arcos que se chocam) / uma delas abre para fora;
 *  coluna 4, porta.banho_pequeno_sentido: banho de 2,2 metros quadrados com a porta abrindo sobre o vaso / abrindo para fora;
 *  linha 3: corredor com portas frente a frente a 0,15 m de desalinho (à esquerda) e alinhadas (à direita);
 *           suíte com uma porta no meio de cada parede (sem parede livre para a cabeceira) / com as portas junto aos cantos;
 *  linha 4: sala com porta de banho em linha com o vaso (vista direta) / com o vaso fora da linha.
 */
export const ESPERADO_PORTAS = ['porta.canto', 'porta.dobradica', 'porta.arcos_cruzados', 'porta.banho_pequeno_sentido', 'porta.alinhamento', 'porta.cabeceira', 'porta.vista_direta'] as const;

const T = 'lv_0';
const COL = [0, 6, 12.5, 19.5];
const LIN = [0, 6, 12, 22];

const desloca = (cmds: Command[], dx: number, dy: number): Command[] =>
  cmds.map((q) => (q.type === 'addWall' ? { ...q, wall: { ...q.wall, a: { x: q.wall.a.x + dx, y: q.wall.a.y + dy }, b: { x: q.wall.b.x + dx, y: q.wall.b.y + dy } } } : q));

interface Cel {
  c: Command[];
  id: string;
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/** Casinha retangular w × h com o perímetro em (x0, y0) e um ambiente nomeado. */
function cel(c: Command[], id: string, x0: number, y0: number, w: number, h: number, nome: string): Cel {
  c.push(...desloca(perimetro(T, id, w, h), x0, y0));
  c.push(ambiente(`${id}-amb`, T, nome, x0 + w / 2, y0 + h / 2));
  return { c, id, x0, y0, w, h };
}

type Face = 'S' | 'O' | 'N' | 'L';
/** Porta/janela na face da casinha, a `pos` metros do canto sudoeste, medido ao longo da face. */
function vao(k: Cel, face: Face, pos: number, o: { id: string; janela?: boolean; pequena?: boolean; fora?: boolean; mao?: boolean; tipo?: string }): void {
  const offset = face === 'S' ? k.w - pos : face === 'L' ? k.h - pos : pos;
  const tipo = o.tipo ?? 'ot_p80';
  if (o.janela) k.c.push(janela(`${k.id}-${o.id}`, `${k.id}-${face}`, 'ot_j240', offset));
  // o perímetro tem a face externa à esquerda: sem flipFacing a folha abre para fora; com ele, para dentro
  else k.c.push(porta(`${k.id}-${o.id}`, `${k.id}-${face}`, tipo, offset, { flipFacing: !o.fora, flipHand: !!o.mao }));
}

const componente = (id: Id, familyId: Id, x: number, y: number, tipo?: string): Command => ({
  type: 'addComponent',
  component: { id, kind: 'component', familyId, typeId: tipo ?? null, levelId: T, x, y, z: 0, rotation: 0, mirrored: false, mark: '' },
});

export function portasCritico(): Project {
  const c: Command[] = [];
  const fam = familiaDaBiblioteca('fam_vaso_sanitario');
  if (fam) c.push({ type: 'upsertFamily', family: fam });

  // ── coluna 1: canto ──
  for (const [i, pos] of [[0, 0.55], [1, 0.65]] as const) {
    const k = cel(c, `P1${i}`, COL[0]!, LIN[i]!, 4, 3.4, 'Quarto');
    vao(k, 'S', k.w - pos, { id: 'p' });
    vao(k, 'N', 2, { id: 'j', janela: true });
  }
  // ── coluna 2: dobradiça ──
  for (const [i, mao] of [[0, true], [1, false]] as const) {
    const k = cel(c, `P2${i}`, COL[1]!, LIN[i]!, 4, 3.4, 'Quarto');
    vao(k, 'S', 3, { id: 'p', mao });
    vao(k, 'N', 2, { id: 'j', janela: true });
  }
  // ── coluna 3: arcos cruzados ──
  for (const [i, fora] of [[0, false], [1, true]] as const) {
    const k = cel(c, `P3${i}`, COL[2]!, LIN[i]!, 4.6, 4, 'Sala');
    vao(k, 'S', 0.7, { id: 'pA', mao: true });
    vao(k, 'O', 0.7, { id: 'pB', fora });
    vao(k, 'N', 2.3, { id: 'j', janela: true });
  }
  // ── coluna 4: banho pequeno, porta sobre o vaso ──
  for (const [i, fora] of [[0, false], [1, true]] as const) {
    const k = cel(c, `P4${i}`, COL[3]!, LIN[i]!, 1.5, 2.1, 'Banho');
    vao(k, 'S', 0.75, { id: 'p', fora });
    vao(k, 'N', 0.75, { id: 'j', janela: true, pequena: true });
    c.push(componente(`P4${i}-vaso`, 'fam_vaso_sanitario', k.x0 + 0.75 - 0.18, k.y0 + 1.25, 'vaso360'));
  }

  // ── linha 3: corredor com portas frente a frente (esquerda: 0,15 m de desalinho; direita: alinhadas) ──
  {
    const y = LIN[2]!;
    c.push(...desloca(perimetro(T, 'P5', 12, 9), 0, y));
    c.push(parede('P5-s', T, [0, y + 3.5], [12, y + 3.5], INT), parede('P5-n', T, [0, y + 4.8], [12, y + 4.8], INT));
    c.push(parede('P5-a', T, [6, y], [6, y + 3.5], INT), parede('P5-b', T, [6, y + 4.8], [6, y + 9], INT));
    // paredes interiores correm de x = 0 a 12: offset = x
    c.push(porta('P5-d1', 'P5-s', 'ot_p80', 3), porta('P5-d3', 'P5-n', 'ot_p80', 3.15));
    c.push(porta('P5-d2', 'P5-s', 'ot_p80', 9), porta('P5-d4', 'P5-n', 'ot_p80', 9));
    c.push(porta('P5-pr', 'P5-L', 'ot_p90', 9 - 4.15));
    for (const [id, x, face] of [['jq1', 3, 'S'], ['jq2', 9, 'S'], ['jq3', 3, 'N'], ['jq4', 9, 'N']] as const) c.push(janela(`P5-${id}`, `P5-${face}`, 'ot_j240', face === 'S' ? 12 - x : x));
    c.push(
      ambiente('P5-q1', T, 'Quarto 1', 3, y + 1.7),
      ambiente('P5-q2', T, 'Quarto 2', 9, y + 1.7),
      ambiente('P5-cor', T, 'Corredor', 6, y + 4.15),
      ambiente('P5-q3', T, 'Quarto 3', 3, y + 6.9),
      ambiente('P5-q4', T, 'Quarto 4', 9, y + 6.9),
    );
  }
  // ── linha 3, direita: suíte com porta no meio de cada parede (ruim) e junto aos cantos, dobradiça no canto (boa) ──
  for (const [i, cantos] of [[0, false], [1, true]] as const) {
    const k = cel(c, `P6${i}`, 13.5 + i * 5, LIN[2]!, 3.9, 3.2, 'Quarto');
    const pos = cantos ? { S: 0.75, N: 3.15, O: 2.45, L: 0.75 } : { S: 1.95, N: 1.95, O: 1.6, L: 1.6 };
    for (const [face, id] of [['S', 'p1'], ['N', 'p2'], ['O', 'p3'], ['L', 'p4']] as const) vao(k, face, pos[face], { id, mao: cantos });
  }
  // ── linha 4: sala com banho; vaso em linha com a porta (ruim) ou fora da linha (boa) ──
  for (const [i, xv] of [[0, 0.8], [1, 1.32]] as const) {
    const x0 = i * 8;
    const y0 = LIN[3]!;
    c.push(...desloca(perimetro(T, `P7${i}`, 6.5, 5.4), x0, y0));
    c.push(parede(`P7${i}-i`, T, [x0, y0 + 3], [x0 + 1.6, y0 + 3], INT), parede(`P7${i}-j`, T, [x0 + 1.6, y0 + 3], [x0 + 1.6, y0 + 5.4], INT));
    c.push(porta(`P7${i}-pBanho`, `P7${i}-i`, 'ot_p80', 0.8));
    c.push(porta(`P7${i}-pRua`, `P7${i}-S`, 'ot_p90', 1.5));
    c.push(janela(`P7${i}-jSala`, `P7${i}-O`, 'ot_j240', 1.5), janela(`P7${i}-jSala2`, `P7${i}-L`, 'ot_j240', 3.5), janela(`P7${i}-jBanho`, `P7${i}-N`, 'ot_j120', 0.8));
    c.push(ambiente(`P7${i}-sala`, T, 'Sala', x0 + 4.5, y0 + 1.5), ambiente(`P7${i}-banho`, T, 'Banho', x0 + 0.8, y0 + 4.2));
    c.push(componente(`P7${i}-vaso`, 'fam_vaso_sanitario', x0 + xv - 0.18, y0 + 4.5, 'vaso360'));
  }
  return montar(c, 'Portas (teste do crítico)');
}
