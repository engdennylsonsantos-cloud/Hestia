import type { Vec2 } from '@hestia/geom';
import { penetracao } from './geometriaMoveis.ts';
import type { AberturaAnalisavel, PavimentoAnalisavel, ParedeResumo } from './tipos.ts';

/** Setor de 90° em torno da dobradiça `h`, da direção fechada à aberta, com raio `r`. */
export function setorDaFolha(h: Vec2, dirFechada: Vec2, dirAberta: Vec2, r: number): Vec2[] {
  const a0 = Math.atan2(dirFechada.y, dirFechada.x);
  let da = Math.atan2(dirAberta.y, dirAberta.x) - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const pts: Vec2[] = [h];
  for (let i = 0; i <= 8; i++) {
    const a = a0 + (da * i) / 8;
    pts.push({ x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r });
  }
  return pts;
}

/**
 * Setores da folha aberta (um por folha). Convenção: a face da parede do lado da folha fica a ±espessura/2 da normal; a
 * dobradiça fica perto de `a` (flipHand falso) ou de `b`; folha dupla articula nas duas pontas.
 */
export function varreduraDaFolha(o: { c: Vec2; u: Vec2; n: Vec2; espessura: number; largura: number; giraPara: 'esquerda' | 'direita'; folhas: number; flipHand: boolean }): Vec2[][] {
  const { c, u, n } = o;
  const s = o.giraPara === 'esquerda' ? 1 : -1;
  const hw = o.largura / 2;
  const faceN = (s * o.espessura) / 2;
  const aberta = { x: n.x * s, y: n.y * s };
  const mk = (hx: number, dirFechada: Vec2, len: number): Vec2[] => setorDaFolha({ x: c.x + u.x * hx + n.x * faceN, y: c.y + u.y * hx + n.y * faceN }, dirFechada, aberta, len);
  if (o.folhas === 2) return [mk(-hw, u, hw), mk(hw, { x: -u.x, y: -u.y }, hw)];
  const h = o.flipHand ? 1 : -1;
  return [mk(h * hw, { x: -h * u.x, y: -h * u.y }, o.largura)];
}

const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });

/** Parede (reta) que hospeda a abertura; nulo se não está no resumo ou é curva. */
export function paredeDaAbertura(pav: PavimentoAnalisavel, ab: AberturaAnalisavel): ParedeResumo | null {
  const w = pav.paredes.find((p) => p.id === ab.paredeId);
  return w && Math.abs(w.sag) < 1e-3 ? w : null;
}

/** Obstrução ao longo de uma parede: faixa [de, ate] (m a partir de `a`), do lado `lado` (+1 esquerda, −1 direita, 0 os dois). */
export interface Obstrucao {
  de: number;
  ate: number;
  lado: 1 | -1 | 0;
  /** Parede perpendicular que causa a obstrução (ausente nas pontas livres). */
  paredeId?: string;
}

/**
 * Paredes que cruzam ou encostam no eixo de `w` (ângulo acima de 30°), vistas ao longo de `w`; pontas livres de `w` entram como
 * obstruções sem espessura. Serve para medir batente e folga para a folha encostar.
 */
export function obstrucoesDaParede(pav: PavimentoAnalisavel, w: ParedeResumo): { obstrucoes: Obstrucao[]; comprimento: number; u: Vec2; n: Vec2 } {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
  const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
  const n = { x: -u.y, y: u.x };
  const tol = w.espessura / 2 + 0.03;
  const obs: Obstrucao[] = [];
  for (const v of pav.paredes) {
    if (v.id === w.id || Math.abs(v.sag) > 1e-3) continue;
    const Lv = Math.hypot(v.b.x - v.a.x, v.b.y - v.a.y);
    if (Lv < 1e-6) continue;
    const uv = { x: (v.b.x - v.a.x) / Lv, y: (v.b.y - v.a.y) / Lv };
    const seno = Math.abs(u.x * uv.y - u.y * uv.x);
    if (seno < 0.5) continue;
    const pa = sub(v.a, w.a);
    const pb = sub(v.b, w.a);
    const da = dot(pa, n);
    const db = dot(pb, n);
    const ta = dot(pa, u);
    const tb = dot(pb, u);
    const meia = v.espessura / (2 * seno);
    const push = (t: number, lado: 1 | -1 | 0): void => {
      if (t < -v.espessura || t > L + v.espessura) return;
      obs.push({ de: t - meia, ate: t + meia, lado, paredeId: v.id });
    };
    const ladoDe = (d: number): 1 | -1 | 0 => (d > tol ? 1 : d < -tol ? -1 : 0);
    const naA = Math.abs(da) <= tol;
    const naB = Math.abs(db) <= tol;
    if (naA && !naB) push(ta, ladoDe(db));
    else if (naB && !naA) push(tb, ladoDe(da));
    else if (!naA && !naB && da * db < 0) push(ta + ((tb - ta) * da) / (da - db), 0);
  }
  for (const e of [0, L]) if (!obs.some((o) => e >= o.de - 0.15 && e <= o.ate + 0.15)) obs.push({ de: e, ate: e, lado: 0 });
  return { obstrucoes: obs, comprimento: L, u, n };
}

export interface FolgasPorta {
  /** Trecho livre (m) entre a borda do vão e a obstrução mais próxima, do lado de `a` e do lado de `b` (Infinity = nenhuma). */
  a: number;
  b: number;
  obstrucaoA?: Obstrucao;
  obstrucaoB?: Obstrucao;
  /** Posição do centro do vão sobre a parede (m desde `a`) e comprimento da parede. */
  s: number;
  comprimento: number;
  u: Vec2;
}

/**
 * Folgas laterais de uma porta. `lado` restringe às paredes perpendiculares daquele lado da parede (a folha aberta só
 * encosta nelas); 0 conta todas.
 */
export function folgasDaPorta(pav: PavimentoAnalisavel, ab: AberturaAnalisavel, lado: 1 | -1 | 0 = 0): FolgasPorta | null {
  const w = paredeDaAbertura(pav, ab);
  if (!w) return null;
  const { obstrucoes, comprimento, u } = obstrucoesDaParede(pav, w);
  const s = dot(sub(ab.centro, w.a), u);
  const hw = ab.largura / 2;
  const ini = s - hw;
  const fim = s + hw;
  let a = Infinity;
  let b = Infinity;
  let oa: Obstrucao | undefined;
  let ob: Obstrucao | undefined;
  for (const o of obstrucoes) {
    if (lado !== 0 && o.lado !== 0 && o.lado !== lado) continue;
    const centro = (o.de + o.ate) / 2;
    if (centro <= s) {
      const g = Math.max(0, ini - o.ate);
      if (g < a) {
        a = g;
        oa = o;
      }
    } else {
      const g = Math.max(0, o.de - fim);
      if (g < b) {
        b = g;
        ob = o;
      }
    }
  }
  return { a, b, obstrucaoA: oa, obstrucaoB: ob, s, comprimento, u };
}

/** Menor distância (m) entre dois polígonos convexos que não se tocam (0 se se cruzam). */
export function distanciaConvexa(a: readonly Vec2[], b: readonly Vec2[]): number {
  const ds = (p: Vec2, q0: Vec2, q1: Vec2): number => {
    const ex = q1.x - q0.x;
    const ey = q1.y - q0.y;
    const L2 = ex * ex + ey * ey;
    const t = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - q0.x) * ex + (p.y - q0.y) * ey) / L2));
    return Math.hypot(p.x - (q0.x + ex * t), p.y - (q0.y + ey * t));
  };
  let m = Infinity;
  for (const [x, y] of [[a, b], [b, a]] as const) for (const p of x) for (let i = 0; i < y.length; i++) m = Math.min(m, ds(p, y[i]!, y[(i + 1) % y.length]!));
  return m;
}

/** Relação entre dois setores convexos: penetração (m, SAT) e distância quando separados. */
export function relacaoDeSetores(a: readonly Vec2[], b: readonly Vec2[]): { penetracao: number; distancia: number } {
  const pen = penetracao(a, b);
  return { penetracao: pen, distancia: pen > 0 ? 0 : distanciaConvexa(a, b) };
}
