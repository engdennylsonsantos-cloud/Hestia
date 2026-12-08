import type { Vec2 } from '@hestia/geom';
import { wallThicknessOf, wallType, wallsOnLevel, type Id, type Project, type Wall } from '@hestia/model';

/*
 * Geometria de uma FACE de parede para pontos elétricos embutidos (fichas M51 e M54). Convenção do encaixe da biblioteca: o móvel
 * tem a frente em y local = 0 voltada para o lado livre, x local corre no sentido contrário ao da face e y local entra na parede.
 * Unidades: metros e radianos no plano, como o resto do projeto.
 */

export type LadoDaParede = 'esquerda' | 'direita';

export interface FaceDaParede {
  parede: Wall;
  lado: LadoDaParede;
  /** Comprimento do eixo (m). */
  comprimento: number;
  /** Direção unitária do eixo a→b. */
  d: Vec2;
  /** Direção da face (a→b na esquerda, b→a na direita): o lado livre fica à esquerda dela. */
  df: Vec2;
  /** Normal da face para o lado livre. */
  nf: Vec2;
  /** Meia espessura (m). */
  meia: number;
}

export type ResultadoFace = { ok: true; face: FaceDaParede } | { ok: false; motivo: string };

/** Face `lado` da parede reta e vertical `paredeId` do nível; recusa parede curva, inclinada ou de outro nível, com o motivo em português. */
export function faceDaParede(p: Project, paredeId: Id, nivelId: Id, lado: LadoDaParede = 'esquerda'): ResultadoFace {
  const e = p.elements[paredeId];
  if (e?.kind !== 'wall') return { ok: false, motivo: 'Clique numa parede.' };
  if (e.levelId !== nivelId) return { ok: false, motivo: 'A parede está em outro pavimento.' };
  if (e.sag !== 0) return { ok: false, motivo: 'Parede curva: o ponto elétrico só entra em parede reta.' };
  if (e.tilt !== undefined && e.tilt !== 0) return { ok: false, motivo: 'Parede inclinada: o ponto elétrico só entra em parede vertical.' };
  const dx = e.b.x - e.a.x;
  const dy = e.b.y - e.a.y;
  const comprimento = Math.hypot(dx, dy);
  if (comprimento === 0) return { ok: false, motivo: 'A parede não tem comprimento.' };
  const d = { x: dx / comprimento, y: dy / comprimento };
  const n = { x: -d.y, y: d.x };
  const meia = wallThicknessOf(wallType(p, e)) / 2;
  const esquerda = lado === 'esquerda';
  return { ok: true, face: { parede: e, lado, comprimento, d, df: esquerda ? d : { x: -d.x, y: -d.y }, nf: esquerda ? n : { x: -n.x, y: -n.y }, meia } };
}

/** Ponto da face (m) à distância `aoLongo` do início `a` da parede, medida sobre o eixo. */
export function pontoDaFace(f: FaceDaParede, aoLongo: number): Vec2 {
  return { x: f.parede.a.x + f.d.x * aoLongo + f.nf.x * f.meia, y: f.parede.a.y + f.d.y * aoLongo + f.nf.y * f.meia };
}

/** Pose (x, y, rotação) de uma peça de `larguraMm` centrada em `aoLongo`, com a frente rente à face e o corpo entrando na parede. */
export function poseNaFace(f: FaceDaParede, aoLongo: number, larguraMm: number): { x: number; y: number; rotation: number } {
  const c = pontoDaFace(f, aoLongo);
  const meia = larguraMm / 2000;
  // Mesmo intervalo do encaixe da biblioteca: (−π, π], com −π virando π.
  const rotation = Math.atan2(-f.df.y, -f.df.x);
  return { x: c.x + f.df.x * meia, y: c.y + f.df.y * meia, rotation: rotation <= -Math.PI ? rotation + 2 * Math.PI : rotation };
}

/** Inverso de `poseNaFace`: posição ao longo do eixo (m) do centro da peça, ou `null` se a peça não está nesta face (rotação ou afastamento). */
export function aoLongoDaPeca(f: FaceDaParede, peca: { x: number; y: number; rotation: number }, larguraMm: number): number | null {
  const rot = Math.atan2(-f.df.y, -f.df.x);
  const dif = Math.abs(Math.atan2(Math.sin(peca.rotation - rot), Math.cos(peca.rotation - rot)));
  if (dif > 1e-4) return null;
  const meia = larguraMm / 2000;
  const c = { x: peca.x - f.df.x * meia, y: peca.y - f.df.y * meia };
  const rx = c.x - f.parede.a.x;
  const ry = c.y - f.parede.a.y;
  const normal = rx * f.nf.x + ry * f.nf.y;
  if (Math.abs(normal - f.meia) > 0.02) return null;
  const s = rx * f.d.x + ry * f.d.y;
  return s < -0.02 || s > f.comprimento + 0.02 ? null : s;
}

/**
 * A parede e a face sob um ponto do plano (clique do usuário): a parede reta do nível cuja face fica a até `tol` (m) do ponto, com a
 * posição ao longo do eixo e o lado do ponto. `null` se nenhuma parede está perto. Paredes curvas e inclinadas ficam de fora.
 */
export function localizarParedeNoPonto(p: Project, nivelId: Id, ponto: Vec2, tol = 0.4): { paredeId: Id; posicaoAoLongo: number; lado: LadoDaParede } | null {
  let melhor: { paredeId: Id; posicaoAoLongo: number; lado: LadoDaParede; custo: number } | null = null;
  for (const w of wallsOnLevel(p, nivelId)) {
    const r = faceDaParede(p, w.id, nivelId, 'esquerda');
    if (!r.ok) continue;
    const { d, comprimento, meia } = r.face;
    const rx = ponto.x - w.a.x;
    const ry = ponto.y - w.a.y;
    const s = rx * d.x + ry * d.y;
    if (s < -tol || s > comprimento + tol) continue;
    const q = -rx * d.y + ry * d.x;
    const custo = Math.abs(Math.abs(q) - meia);
    if (Math.abs(q) > meia + tol || (melhor && custo >= melhor.custo)) continue;
    melhor = { paredeId: w.id, posicaoAoLongo: Math.min(comprimento, Math.max(0, s)), lado: q >= 0 ? 'esquerda' : 'direita', custo };
  }
  return melhor ? { paredeId: melhor.paredeId, posicaoAoLongo: melhor.posicaoAoLongo, lado: melhor.lado } : null;
}
