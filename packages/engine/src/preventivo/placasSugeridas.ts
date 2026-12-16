import type { Vec2 } from '@hestia/geom';
import type { Id, Project } from '@hestia/model';
import { levelFrames } from '../resolve.ts';
import { notaPreventivo } from './notas.ts';
import { portasDoNivel } from './portas.ts';
import { comprimentoDaPolilinhaMm, pontosDaRotaEmMetros } from './rotaFuga.ts';

/*
 * PLACAS SUGERIDAS (ficha M98): a ÚNICA sugestão automática do preventivo, porque placa de sinalização não é ponto elétrico. Uma placa
 * de saída sobre a porta de saída e uma seta a cada `incendio.fuga.distanciaMax / 2` ao longo da rota e em cada mudança de direção,
 * na parede mais próxima. Só DEVOLVE a sugestão (nunca grava); aplicar é outra ação. Nunca devolve luminária, tomada nem bloco de emergência.
 */

export const FAMILIA_SUGERIDA_SAIDA = 'fam_inc_placa_saida';
export const FAMILIA_SUGERIDA_SETA = 'fam_inc_placa_seta';
/** Mudança de direção (graus) a partir da qual o vértice ganha uma seta. */
const ANGULO_CURVA_GRAUS = 20;
/** Distância máxima (m) do ponto da rota até a parede que recebe a seta. */
const ALCANCE_PAREDE = 3;
/** Duas sugestões mais próximas que isto (m) viram uma só. */
const DISTANCIA_MINIMA = 1;
/** Metade da largura (m) das placas de saída e seta (300 mm): a origem da família é o canto, então a placa é deslocada para ficar centrada. */
const METADE_LARGURA = 0.15;

export interface PlacaSugerida {
  familiaId: string;
  /** Posição (m) da origem da instância, já na face da parede. */
  posicao: Vec2;
  /** Rotação (rad) da instância: a frente da placa olha para o lado livre. */
  rotation: number;
  /** Parede que recebe a placa. */
  parede: Id;
  /** Altura de instalação (mm) da nota `incendio.placaSaida.altura`. */
  hInstMm: number;
}

/**
 * Face de parede do nível mais próxima do ponto (as duas faces de cada parede reta, pelo quadro da parede, que já considera a linha
 * de localização): devolve o ponto da face, a direção `d` da face com o lado livre à ESQUERDA (voltado ao ponto) e a normal `n`.
 */
function faceMaisPerto(p: Project, nivelId: Id, q: Vec2): { id: Id; foot: Vec2; d: Vec2; n: Vec2; dist: number } | null {
  let melhor: { id: Id; foot: Vec2; d: Vec2; n: Vec2; dist: number } | null = null;
  for (const f of levelFrames(p, nivelId)) {
    if (f.arc || f.length < 1e-9) continue;
    for (const s of [f.sHi, f.sLo]) {
      const ox = f.a.x + f.n.x * s;
      const oy = f.a.y + f.n.y * s;
      const t = Math.min(f.length, Math.max(0, (q.x - ox) * f.u.x + (q.y - oy) * f.u.y));
      const foot = { x: ox + f.u.x * t, y: oy + f.u.y * t };
      const dist = Math.hypot(q.x - foot.x, q.y - foot.y);
      if (melhor && dist >= melhor.dist) continue;
      const lado = (q.x - foot.x) * f.n.x + (q.y - foot.y) * f.n.y >= 0 ? 1 : -1;
      const n = { x: f.n.x * lado, y: f.n.y * lado };
      melhor = { id: f.wall.id, foot, d: { x: n.y, y: -n.x }, n, dist };
    }
  }
  return melhor;
}

function naParede(p: Project, nivelId: Id, familiaId: string, q: Vec2, hInstMm: number, alcance: number): PlacaSugerida | null {
  const w = faceMaisPerto(p, nivelId, q);
  if (!w || w.dist > alcance) return null;
  return {
    familiaId,
    parede: w.id,
    hInstMm,
    rotation: Math.atan2(-w.d.y, -w.d.x),
    posicao: { x: w.foot.x + w.d.x * METADE_LARGURA, y: w.foot.y + w.d.y * METADE_LARGURA },
  };
}

/** Sugere as placas de uma rota de fuga. Rota inexistente, sem saída ou sem parede por perto devolve só o que couber. Não lança. */
export function sugerirPlacas(p: Project, rotaId: Id): PlacaSugerida[] {
  const out: PlacaSugerida[] = [];
  try {
    const r = p.rotasFuga?.[rotaId];
    if (!r) return out;
    const altura = notaPreventivo(p, 'incendio.placaSaida.altura');
    const pts = pontosDaRotaEmMetros(r);
    const longe = (q: Vec2): boolean => out.every((s) => Math.hypot(s.posicao.x - q.x, s.posicao.y - q.y) >= DISTANCIA_MINIMA);
    const porta = r.saidaId !== undefined ? portasDoNivel(p, r.nivelId).find((x) => x.id === r.saidaId) : undefined;
    if (porta) {
      // A placa fica na face da parede voltada para a rota: o ponto de referência é o centro da porta deslocado para o lado de quem chega.
      const antes = pts[pts.length - 2];
      const lado = antes ? ((antes.x - porta.centro.x) * porta.n.x + (antes.y - porta.centro.y) * porta.n.y >= 0 ? 1 : -1) : 1;
      const ref = { x: porta.centro.x + porta.n.x * lado * (porta.espessura / 2 + 0.05), y: porta.centro.y + porta.n.y * lado * (porta.espessura / 2 + 0.05) };
      const s = naParede(p, r.nivelId, FAMILIA_SUGERIDA_SAIDA, ref, altura, 0.5);
      if (s) out.push(s);
    }
    const passoMm = notaPreventivo(p, 'incendio.fuga.distanciaMax') / 2;
    const tentarSeta = (q: Vec2): void => {
      const s = naParede(p, r.nivelId, FAMILIA_SUGERIDA_SETA, q, altura, ALCANCE_PAREDE);
      if (s && longe(s.posicao)) out.push(s);
    };
    // Mudanças de direção nos vértices internos.
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1]!; const b = pts[i]!; const c = pts[i + 1]!;
      const a1 = Math.atan2(b.y - a.y, b.x - a.x);
      const a2 = Math.atan2(c.y - b.y, c.x - b.x);
      let d = Math.abs(a2 - a1);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if ((d * 180) / Math.PI >= ANGULO_CURVA_GRAUS) tentarSeta(b);
    }
    // A cada `passoMm` ao longo da rota.
    const total = comprimentoDaPolilinhaMm(pts);
    for (let alvo = passoMm; passoMm > 0 && alvo < total; alvo += passoMm) {
      let falta = alvo / 1000;
      for (let i = 1; i < pts.length; i++) {
        const c = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
        if (falta <= c && c > 0) {
          const k = falta / c;
          tentarSeta({ x: pts[i - 1]!.x + (pts[i]!.x - pts[i - 1]!.x) * k, y: pts[i - 1]!.y + (pts[i]!.y - pts[i - 1]!.y) * k });
          break;
        }
        falta -= c;
      }
    }
  } catch {
    return out;
  }
  return out;
}

/** Quadrado orientado (anel em metros) para a prévia da placa sugerida: 300 mm ao longo da parede e 150 mm para dentro dela. */
export function anelDaPlaca(s: PlacaSugerida): Vec2[] {
  const c = Math.cos(s.rotation);
  const sn = Math.sin(s.rotation);
  const pt = (lx: number, ly: number): Vec2 => ({ x: s.posicao.x + lx * c - ly * sn, y: s.posicao.y + lx * sn + ly * c });
  return [pt(0, 0), pt(0.3, 0), pt(0.3, 0.05), pt(0, 0.05)];
}
