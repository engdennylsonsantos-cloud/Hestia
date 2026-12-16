/*
 * Arredondamento e chanfro de cantos 2D (F3): transforma vértices de qualquer polígono fechado (convexo ou côncavo)
 * em arcos tangentes (`raioM > 0`) ou chanfros planos (`chanfroM > 0`), limitando o recuo a 45 % das duas arestas
 * vizinhas para jamais inverter ou cruzar segmentos quando a família muda de medida.
 * Inclui também `insetPoligono` para recuo/chanfro/arredondamento de arestas de extrusão.
 */

export type Pt2 = [number, number];

const EPS = 1e-9;

function areaAssinada(pts: readonly Pt2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

/** Aplica `chanfroM` (prioridade quando > 0) ou `raioM` nos cantos do polígono fechado. */
export function aplicarCantosNoPoligono(pts: readonly Pt2[], raioM: number, chanfroM: number, segsCanto = 6): Pt2[] {
  if (pts.length < 3 || (!(raioM > EPS) && !(chanfroM > EPS))) return [...pts];
  const saida: Pt2[] = [];
  const pushUnique = (q: Pt2): void => {
    const prev = saida[saida.length - 1];
    if (prev && Math.hypot(q[0] - prev[0], q[1] - prev[1]) < 1e-9) return;
    saida.push(q);
  };

  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const ant = pts[(i - 1 + n) % n]!;
    const atu = pts[i]!;
    const prox = pts[(i + 1) % n]!;
    const dx1 = ant[0] - atu[0], dy1 = ant[1] - atu[1];
    const dx2 = prox[0] - atu[0], dy2 = prox[1] - atu[1];
    const d1 = Math.hypot(dx1, dy1);
    const d2 = Math.hypot(dx2, dy2);
    if (d1 < EPS || d2 < EPS) { pushUnique(atu); continue; }
    const u1x = dx1 / d1, u1y = dy1 / d1;
    const u2x = dx2 / d2, u2y = dy2 / d2;
    const cos = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const theta = Math.acos(cos);
    if (theta <= 1e-4 || theta >= Math.PI - 1e-4) { pushUnique(atu); continue; }

    const maxRecuo = 0.45 * Math.min(d1, d2);
    if (chanfroM > EPS) {
      const t = Math.min(chanfroM, maxRecuo);
      pushUnique([atu[0] + u1x * t, atu[1] + u1y * t]);
      pushUnique([atu[0] + u2x * t, atu[1] + u2y * t]);
      continue;
    }

    const half = theta / 2;
    const tanHalf = Math.tan(half);
    const sinHalf = Math.sin(half);
    const rMax = maxRecuo * tanHalf;
    const rEf = Math.min(raioM, rMax);
    if (!(rEf > EPS)) { pushUnique(atu); continue; }
    const tEf = rEf / tanHalf;
    const bx = u1x + u2x, by = u1y + u2y;
    const bn = Math.hypot(bx, by);
    if (bn < EPS) { pushUnique(atu); continue; }
    const cx = atu[0] + (rEf / sinHalf) * (bx / bn);
    const cy = atu[1] + (rEf / sinHalf) * (by / bn);
    const aIni = Math.atan2(atu[1] + u1y * tEf - cy, atu[0] + u1x * tEf - cx);
    const aFim = Math.atan2(atu[1] + u2y * tEf - cy, atu[0] + u2x * tEf - cx);
    let delta = aFim - aIni;
    while (delta <= -Math.PI) delta += 2 * Math.PI;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    for (let k = 0; k <= segsCanto; k++) {
      const ang = aIni + (delta * k) / segsCanto;
      pushUnique([cx + rEf * Math.cos(ang), cy + rEf * Math.sin(ang)]);
    }
  }
  if (saida.length > 2) {
    const first = saida[0]!;
    const last = saida[saida.length - 1]!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9) saida.pop();
  }
  return saida.length >= 3 ? saida : [...pts];
}

/**
 * Recua um polígono simples para dentro do sólido (anti-horário -> direita para fora, esquerda para dentro; horário -> inverso).
 * Retorna `null` se a distância inverter a área ou degenerar o contorno.
 */
export function insetPoligono(pts: readonly Pt2[], distM: number): Pt2[] | null {
  const n = pts.length;
  if (n < 3 || !(distM > EPS)) return [...pts];
  const areaAntes = areaAssinada(pts);
  if (Math.abs(areaAntes) < 1e-12) return null;
  const ccw = areaAntes > 0;
  const sinal = ccw ? 1 : -1;

  const normais: Pt2[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < EPS) return null;
    normais.push([(-dy / len) * sinal, (dx / len) * sinal]);
  }

  const out: Pt2[] = [];
  for (let i = 0; i < n; i++) {
    const n1 = normais[(i - 1 + n) % n]!;
    const n2 = normais[i]!;
    const denom = 1 + (n1[0] * n2[0] + n1[1] * n2[1]);
    if (denom < 0.08) return null;
    const p = pts[i]!;
    const kx = (distM * (n1[0] + n2[0])) / denom;
    const ky = (distM * (n1[1] + n2[1])) / denom;
    out.push([p[0] + kx, p[1] + ky]);
  }
  const areaDepois = areaAssinada(out);
  if (areaDepois * areaAntes <= 0 || Math.abs(areaDepois) < 1e-12) return null;
  return out;
}
