import {
  arcFromSagitta,
  arcLocal,
  arcPointAt,
  arcTangentAt,
  closestOnSegment,
  type Arc,
  type Vec2,
} from '@hestia/geom';
import {
  isBeam,
  isSlab,
  isWall,
  wallThicknessOf,
  type Beam,
  type Id,
  type Project,
  type Slab,
  type Wall,
} from '@hestia/model';
import type { PontoTubo } from './tuboGeometria.ts';

export type TipoHospedeiro = 'parede' | 'viga' | 'laje';

export interface InfoParedeCurva {
  wall: Wall;
  arc: Arc;
  meiaEspessura: number;
}

export interface EixoHospedeiro {
  direcao: Vec2;
  tipo: TipoHospedeiro;
  rotulo: string;
  elementId: Id;
  paredeCurva?: InfoParedeCurva;
}

export interface SnapEixoHospedeiro {
  ponto: Vec2;
  eixo: EixoHospedeiro;
  rotulo: string;
}

const TOL_PADRAO = 0.35;
const LIMITE_ANGULO_CURVA_RAD = (5 * Math.PI) / 180;
const PASSO_FLEXIVEL_RAD = (12 * Math.PI) / 180;

function normalizar2(dx: number, dy: number): Vec2 | null {
  const n = Math.hypot(dx, dy);
  return n > 1e-6 ? { x: dx / n, y: dy / n } : null;
}

function meiaEspessuraParede(p: Project, w: Wall): number {
  const wt = p.wallTypes[w.typeId];
  return wt ? Math.max(0.05, wallThicknessOf(wt) / 2) : 0.09;
}

function pontoNoPoligono(pt: Vec2, ring: readonly Vec2[]): boolean {
  let dentro = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = ring[i]!;
    const pj = ring[j]!;
    const cruza = (pi.y > pt.y) !== (pj.y > pt.y)
      && pt.x < ((pj.x - pi.x) * (pt.y - pi.y)) / ((pj.y - pi.y) || 1e-12) + pi.x;
    if (cruza) dentro = !dentro;
  }
  return dentro;
}

function coletarParede(p: Project, w: Wall, pt: Vec2, tol: number, saida: EixoHospedeiro[]): void {
  const meia = meiaEspessuraParede(p, w);
  const alcance = meia + tol;
  if (w.sag && Math.abs(w.sag) > 1e-4) {
    const arc = arcFromSagitta(w.a, w.b, w.sag);
    if (!arc) return;
    const loc = arcLocal(arc, pt);
    if (loc.t < -alcance || loc.t > arc.length + alcance || Math.abs(loc.s) > alcance) return;
    const tClamped = Math.max(0, Math.min(arc.length, loc.t));
    const tang = normalizar2(arcTangentAt(arc, tClamped).x, arcTangentAt(arc, tClamped).y);
    if (!tang) return;
    saida.push({
      direcao: tang,
      tipo: 'parede',
      rotulo: 'Paralelo ao eixo da parede curva',
      elementId: w.id,
      paredeCurva: { wall: w, arc, meiaEspessura: meia },
    });
    return;
  }
  const c = closestOnSegment(pt, w.a, w.b);
  if (Math.hypot(pt.x - c.x, pt.y - c.y) > alcance) return;
  const dir = normalizar2(w.b.x - w.a.x, w.b.y - w.a.y);
  if (!dir) return;
  saida.push({
    direcao: dir,
    tipo: 'parede',
    rotulo: 'Paralelo ao eixo da parede',
    elementId: w.id,
  });
}

function coletarViga(v: Beam, pt: Vec2, tol: number, saida: EixoHospedeiro[]): void {
  const alcance = 0.25 + tol;
  if (v.sag && Math.abs(v.sag) > 1e-4) {
    const arc = arcFromSagitta(v.a, v.b, v.sag);
    if (!arc) return;
    const loc = arcLocal(arc, pt);
    if (loc.t < -alcance || loc.t > arc.length + alcance || Math.abs(loc.s) > alcance) return;
    const tang = arcTangentAt(arc, Math.max(0, Math.min(arc.length, loc.t)));
    const dir = normalizar2(tang.x, tang.y);
    if (!dir) return;
    saida.push({ direcao: dir, tipo: 'viga', rotulo: 'Paralelo ao eixo da viga', elementId: v.id });
    return;
  }
  const c = closestOnSegment(pt, v.a, v.b);
  if (Math.hypot(pt.x - c.x, pt.y - c.y) > alcance) return;
  const dir = normalizar2(v.b.x - v.a.x, v.b.y - v.a.y);
  if (!dir) return;
  saida.push({ direcao: dir, tipo: 'viga', rotulo: 'Paralelo ao eixo da viga', elementId: v.id });
}

function coletarLaje(s: Slab, pt: Vec2, tol: number, saida: EixoHospedeiro[]): void {
  const ring = s.boundary;
  if (ring.length < 3) return;
  const dentro = pontoNoPoligono(pt, ring);
  let melhorDir: Vec2 | null = null;
  let melhorDist = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const c = closestOnSegment(pt, a, b);
    const d = Math.hypot(pt.x - c.x, pt.y - c.y);
    const dir = normalizar2(b.x - a.x, b.y - a.y);
    if (!dir) continue;
    if (d <= tol) {
      saida.push({ direcao: dir, tipo: 'laje', rotulo: 'Paralelo ao eixo da laje', elementId: s.id });
    } else if (dentro && d < melhorDist) {
      melhorDist = d;
      melhorDir = dir;
    }
  }
  if (dentro && melhorDir) {
    saida.push({ direcao: melhorDir, tipo: 'laje', rotulo: 'Paralelo ao eixo da laje', elementId: s.id });
  }
}

/**
 * Lista os eixos de hospedeiros (paredes retas/curvas, vigas e lajes) no nível `levelId` próximos ao ponto `pt`.
 */
export function eixosHospedeirosNoPonto(
  p: Project,
  levelId: Id,
  pt: Vec2,
  tol = TOL_PADRAO,
): EixoHospedeiro[] {
  const saida: EixoHospedeiro[] = [];
  for (const el of Object.values(p.elements)) {
    if (isWall(el) && el.levelId === levelId) coletarParede(p, el, pt, tol, saida);
    else if (isBeam(el) && el.levelId === levelId) coletarViga(el, pt, tol, saida);
    else if (isSlab(el) && el.levelId === levelId) coletarLaje(el, pt, tol, saida);
  }
  return saida;
}

/**
 * Snap de direção paralelo ao eixo do hospedeiro mais próximo dentro de `tolGraus` (além do ortogonal).
 */
export function snapDirecaoHospedeiro(
  origem: Vec2,
  cursor: Vec2,
  eixos: readonly EixoHospedeiro[],
  tolGraus = 6,
): SnapEixoHospedeiro | null {
  const dx = cursor.x - origem.x;
  const dy = cursor.y - origem.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.02 || eixos.length === 0) return null;
  const cosMin = Math.cos((tolGraus * Math.PI) / 180);
  let melhor: { eixo: EixoHospedeiro; cosAbs: number; proj: number } | null = null;
  for (const eixo of eixos) {
    const prod = (dx / dist) * eixo.direcao.x + (dy / dist) * eixo.direcao.y;
    const cosAbs = Math.abs(prod);
    if (cosAbs >= cosMin && (!melhor || cosAbs > melhor.cosAbs)) {
      melhor = { eixo, cosAbs, proj: dx * eixo.direcao.x + dy * eixo.direcao.y };
    }
  }
  if (!melhor) return null;
  return {
    ponto: {
      x: origem.x + melhor.eixo.direcao.x * melhor.proj,
      y: origem.y + melhor.eixo.direcao.y * melhor.proj,
    },
    eixo: melhor.eixo,
    rotulo: melhor.eixo.rotulo,
  };
}

function pontoNaParedeCurva(
  p: Project,
  levelId: Id,
  pt: Vec2,
  tol: number,
): Array<{ wall: Wall; arc: Arc; t: number; s: number }> {
  const out: Array<{ wall: Wall; arc: Arc; t: number; s: number }> = [];
  for (const el of Object.values(p.elements)) {
    if (!isWall(el) || el.levelId !== levelId || !el.sag || Math.abs(el.sag) <= 1e-4) continue;
    const arc = arcFromSagitta(el.a, el.b, el.sag);
    if (!arc) continue;
    const loc = arcLocal(arc, pt);
    const alc = meiaEspessuraParede(p, el) + tol;
    if (loc.t >= -alc && loc.t <= arc.length + alc && Math.abs(loc.s) <= alc) {
      out.push({ wall: el, arc, t: loc.t, s: loc.s });
    }
  }
  return out;
}

function intersecaoTangentes(a: Vec2, ta: Vec2, b: Vec2, tb: Vec2): Vec2 | null {
  const det = ta.x * -tb.y - ta.y * -tb.x;
  if (Math.abs(det) < 1e-6) return null;
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const s = (rx * -tb.y - ry * -tb.x) / det;
  return { x: a.x + ta.x * s, y: a.y + ta.y * s };
}

/**
 * Quando origem e destino acompanham a mesma parede curva no mesmo nível/cota, retorna os pontos do arco ao longo do eixo:
 * - flexível: discretização suave acompanhando a curvatura da parede;
 * - rígido: cordas em ângulos de 45° (quando há `curva45`) ou canto tangente em 90° (quando `curva90`).
 */
export function pontosParedeCurva(
  p: Project,
  levelId: Id,
  a: PontoTubo,
  b: PontoTubo,
  flexivel: boolean,
  temCurva45: boolean,
  temCurva90: boolean,
): PontoTubo[] | null {
  if (a.derivacao || b.derivacao || Math.abs(a.xyz[2] - b.xyz[2]) > 0.05) return null;
  const pa = { x: a.xyz[0], y: a.xyz[1] };
  const pb = { x: b.xyz[0], y: b.xyz[1] };
  const listaA = pontoNaParedeCurva(p, levelId, pa, 0.25);
  const listaB = pontoNaParedeCurva(p, levelId, pb, 0.25);
  const par = listaA
    .map((ia) => ({ ia, ib: listaB.find((x) => x.wall.id === ia.wall.id) }))
    .find((x): x is { ia: NonNullable<typeof x.ia>; ib: NonNullable<typeof x.ib> } => x.ib !== undefined);
  if (!par) return null;

  const { ia, ib } = par;
  const dt = ib.t - ia.t;
  if (Math.abs(dt) < 0.12) return null;
  const ta = arcTangentAt(ia.arc, Math.max(0, Math.min(ia.arc.length, ia.t)));
  if (a.direcao && Math.abs(a.direcao[0] * ta.x + a.direcao[1] * ta.y) < 0.85) return null;
  const dTheta = Math.abs(dt) / ia.arc.radius;
  if (dTheta < LIMITE_ANGULO_CURVA_RAD) return null;

  const z = a.xyz[2];
  const pontoInter = (frac: number): PontoTubo => {
    const t = ia.t + dt * frac;
    const s = ia.s + (ib.s - ia.s) * frac;
    const q = arcPointAt(ia.arc, t, s);
    return { xyz: [q.x, q.y, z], alvo: null };
  };

  if (flexivel) {
    const maxN = Math.max(2, Math.floor(Math.abs(dt) / 0.06));
    const n = Math.min(24, Math.min(maxN, Math.max(2, Math.ceil(dTheta / PASSO_FLEXIVEL_RAD))));
    if (n < 2) return null;
    const pts: PontoTubo[] = [a];
    for (let i = 1; i < n; i++) pts.push(pontoInter(i / n));
    pts.push(b);
    return pts;
  }

  // Rígido com curva 45°: k trechos inscritos dão guinada exata de Δθ/k nos vértices internos.
  if (temCurva45) {
    const k = Math.round(dTheta / (Math.PI / 4));
    if (k >= 2 && Math.abs(dTheta / k - Math.PI / 4) <= 0.05) {
      const pts: PontoTubo[] = [a];
      for (let i = 1; i < k; i++) pts.push(pontoInter(i / k));
      pts.push(b);
      return pts;
    }
  }

  // Rígido de ~90° entre tangentes: 2 segmentos ligados por 1 curva 90° no encontro das tangentes.
  if (temCurva90 && Math.abs(dTheta - Math.PI / 2) <= 0.08) {
    const ta = arcTangentAt(ia.arc, ia.t);
    const tb = arcTangentAt(ia.arc, ib.t);
    const canto = intersecaoTangentes(pa, ta, pb, tb);
    if (canto && Math.hypot(canto.x - pa.x, canto.y - pa.y) >= 0.08 && Math.hypot(pb.x - canto.x, pb.y - canto.y) >= 0.08) {
      return [a, { xyz: [canto.x, canto.y, z], alvo: null }, b];
    }
  }
  return null;
}
