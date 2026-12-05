import type { Vec2 } from '@hestia/geom';
import { DEFAULT_STAIR_TYPES, makeGuardaCorpo, makeStair, type Command, type Id, type Project, type StairLanding, type StairRun } from '@hestia/model';
import { ambiente, janela, montar, perimetro, porta } from './fixtureCriticoRuim.ts';
import { generateLShape, generateStraightRun, generateUShape, generateWinderL, type StairComponentSketch } from './stairGenerators.ts';
import { planStairFree } from './stairFree.ts';
import { generateSpiralRun } from './stairSpiral.ts';

/**
 * Seis casas de 8 × 10 m, uma por gerador de escada (reta, L, U, winder, caracol e livre), todas "boas": pé e chegada com
 * patamar plano, portas longe. Provam que o crítico lê o pé, a chegada e o contorno de cada gerador. O contorno côncavo (L, U,
 * winder, caracol e livre) é recortado por polígono, não por eixo de separação.
 */
export const GERADORES = ['straight', 'lshape', 'ushape', 'winder', 'spiral', 'free'] as const;
export type Gerador = (typeof GERADORES)[number];

const T = 'lv_0';
const S = 'lv_1';
const H = 10;
const W = 8;
const v = (x: number, y: number): Vec2 => ({ x, y });

/** Componentes do gerador, com a base da escada em (x, y0) subindo para +y; largura 1 m e piso 0,28 m. */
function componentes(g: Gerador, x: number, y0: number): Array<StairRun | StairLanding> {
  const dir = v(0, 1);
  const turn = { start: v(x, y0), dir, width: 1, risersFirst: 8, risersSecond: 9, tread: 0.28, turn: 'right' as const };
  const converte = (cs: StairComponentSketch[], by: 'lshape' | 'ushape' | 'winder'): Array<StairRun | StairLanding> =>
    cs.map((c, i) => (c.kind === 'run' ? { id: `c${i}`, kind: 'run', ...c.run, generatedBy: by } : { id: `c${i}`, kind: 'landing', ...c.landing }));
  switch (g) {
    case 'straight': {
      const r = generateStraightRun({ start: v(x, y0), dir, width: 1, risers: 17, tread: 0.28 });
      return [{ id: 'c0', kind: 'run', ...r, generatedBy: 'straight' }];
    }
    case 'lshape':
      return converte(generateLShape(turn), 'lshape');
    case 'ushape':
      return converte(generateUShape({ ...turn, landingDepth: 1.2 }), 'ushape');
    case 'winder':
      return converte(generateWinderL({ ...turn, risersFirst: 8, risersSecond: 8, winderRisers: 3 }), 'winder');
    case 'spiral': {
      const r = generateSpiralRun({ center: v(x, y0 + 1.6), rInner: 0.25, rOuter: 1.25, startAngle: -Math.PI / 2, sweep: Math.PI * 1.9, risers: 17 });
      return [{ id: 'c0', kind: 'run', ...r }];
    }
    case 'free': {
      const tipo = DEFAULT_STAIR_TYPES.find((t) => t.id === 'stt_monolitica')!;
      const pl = planStairFree([v(x, y0), v(x, y0 + 3.2), v(x + 3, y0 + 3.2)], 3, tipo, { width: 1 });
      if ('error' in pl) throw new Error(pl.error);
      return pl.parts.map((c, i) => (c.kind === 'run' ? { id: `c${i}`, kind: 'run', ...c.run, generatedBy: 'free' } : { id: `c${i}`, kind: 'landing', ...c.landing }));
    }
  }
}

/** Comando que cria a escada do gerador, com o pé em (x, y0) no térreo. */
export function escadaDoGerador(id: Id, g: Gerador, x: number, y0: number): Command {
  return { type: 'addStair', stair: makeStair({ id, typeId: 'stt_monolitica', levelId: T, components: componentes(g, x, y0), openingMode: 'full', ...(g === 'free' ? { freePath: [v(x, y0), v(x, y0 + 3.2), v(x + 3, y0 + 3.2)] } : {}) }) };
}

const deslocada = (cmds: Command[], dx: number, dy: number): Command[] =>
  cmds.map((q) => (q.type === 'addWall' ? { ...q, wall: { ...q.wall, a: { x: q.wall.a.x + dx, y: q.wall.a.y + dy }, b: { x: q.wall.b.x + dx, y: q.wall.b.y + dy } } } : q));

/** Uma casa (térreo + sobrado de um só ambiente com porta de varanda) com a escada do gerador, com o canto sudoeste em (x0, yc). */
export function casaDoGerador(c: Command[], g: Gerador, x0: number, yc = 0): void {
  const k = g;
  c.push(...deslocada(perimetro(T, `${k}T`, W, H), x0, yc), ...deslocada(perimetro(S, `${k}S`, W, H), x0, yc));
  c.push(porta(`${k}T-pRua`, `${k}T-L`, 'ot_p90', 3), porta(`${k}S-pVar`, `${k}S-L`, 'ot_p90', 3));
  // janelas: S corre de x = W a 0 (offset = W − x), N de 0 a W, O de y = 0 a H e L de H a 0
  for (const p of [`${k}T`, `${k}S`]) {
    for (const x of [1.5, 4, 6.5]) c.push(janela(`${p}-jS${x}`, `${p}-S`, 'ot_j240', W - x), janela(`${p}-jN${x}`, `${p}-N`, 'ot_j240', x));
    for (const y of [2, 6, 8.5]) c.push(janela(`${p}-jO${y}`, `${p}-O`, 'ot_j240', y));
    c.push(janela(`${p}-jL`, `${p}-L`, 'ot_j240', H - 7.5));
  }
  c.push(ambiente(`${k}T-sala`, T, `Sala ${k}`, x0 + 0.9 * W, yc + 0.7 * H), ambiente(`${k}S-hall`, S, `Sala íntima ${k}`, x0 + 0.9 * W, yc + 0.7 * H));
  c.push(escadaDoGerador(`ES-${k}`, g, x0 + 3.5, yc + 1.5));
  c.push({ type: 'addGuardaCorpo', guardaCorpo: makeGuardaCorpo({ id: `GC-${k}`, levelId: T, typeId: 'gct_balaustres', hospedeiro: { tipo: 'escada', escadaId: `ES-${k}`, lados: { esquerdo: { lance: true, patamar: true }, direito: { lance: true, patamar: true } }, posicaoBase: 'degrau' } }) });
}

export function geradoresCritico(): Project {
  const c: Command[] = [];
  GERADORES.forEach((g, i) => casaDoGerador(c, g, (i % 3) * 10, Math.floor(i / 3) * 12));
  return montar(c, 'Geradores de escada (teste do crítico)');
}
