import type { Vec2 } from '@hestia/geom';
import type { Id } from '../types.ts';
import type { ParedeResumo } from './tipos.ts';

/** Parede reta com direção canônica (u com x > 0, ou x = 0 e y > 0), normal e posição do eixo sobre a normal. */
export interface ParedeEixo {
  parede: ParedeResumo;
  comprimento: number;
  u: Vec2;
  n: Vec2;
  /** Posição do eixo sobre a normal (m). */
  d: number;
  /** Extensão ao longo de `u` (m). */
  t0: number;
  t1: number;
}

export function eixoDaParede(p: ParedeResumo): ParedeEixo | null {
  if (Math.abs(p.sag) > 1e-3) return null;
  const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
  if (L < 1e-6) return null;
  let u = { x: (p.b.x - p.a.x) / L, y: (p.b.y - p.a.y) / L };
  if (u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0)) u = { x: -u.x, y: -u.y };
  const n = { x: -u.y, y: u.x };
  const ta = p.a.x * u.x + p.a.y * u.y;
  const tb = p.b.x * u.x + p.b.y * u.y;
  return { parede: p, comprimento: L, u, n, d: p.a.x * n.x + p.a.y * n.y, t0: Math.min(ta, tb), t1: Math.max(ta, tb) };
}

export const paralelas = (a: ParedeEixo, b: ParedeEixo): boolean => Math.abs(a.u.x * b.u.y - a.u.y * b.u.x) < 0.0175 && a.u.x * b.u.x + a.u.y * b.u.y > 0;

/** Agrupa por direção (1°) e, dentro dela, por posição do eixo (`tol`). Cada linha lista as paredes que a formam. */
export interface LinhaDeEixo {
  u: Vec2;
  n: Vec2;
  d: number;
  paredes: ParedeEixo[];
  comprimento: number;
}

export function linhasDeEixo(eixos: readonly ParedeEixo[], tol: number): LinhaDeEixo[] {
  const grupos: ParedeEixo[][] = [];
  for (const e of eixos) {
    const g = grupos.find((x) => paralelas(x[0]!, e));
    if (g) g.push(e);
    else grupos.push([e]);
  }
  const linhas: LinhaDeEixo[] = [];
  for (const g of grupos) {
    const ord = [...g].sort((a, b) => a.d - b.d);
    let atual: ParedeEixo[] = [];
    const fecha = (): void => {
      if (atual.length === 0) return;
      const maior = atual.reduce((m, x) => (x.comprimento > m.comprimento ? x : m));
      linhas.push({ u: maior.u, n: maior.n, d: maior.d, paredes: atual, comprimento: atual.reduce((s, x) => s + x.comprimento, 0) });
      atual = [];
    };
    for (const e of ord) {
      if (atual.length > 0 && e.d - atual[atual.length - 1]!.d > tol) fecha();
      atual.push(e);
    }
    fecha();
  }
  return linhas;
}

/** Folga (m) entre as extensões ao longo da direção: 0 se se sobrepõem. */
export const folgaAoLongo = (a: ParedeEixo, b: ParedeEixo): number => Math.max(0, Math.max(a.t0, b.t0) - Math.min(a.t1, b.t1));

/** Distância de `p` ao eixo da parede (segmento). */
export function distanciaAoEixo(p: Vec2, w: ParedeResumo): number {
  const ex = w.b.x - w.a.x;
  const ey = w.b.y - w.a.y;
  const L2 = ex * ex + ey * ey;
  const t = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - w.a.x) * ex + (p.y - w.a.y) * ey) / L2));
  return Math.hypot(p.x - (w.a.x + ex * t), p.y - (w.a.y + ey * t));
}

export const idsDe = (e: readonly ParedeEixo[]): Id[] => e.map((x) => x.parede.id);
