import { pointInRing, type Ring, type Vec2 } from '@hestia/geom';
import { isComponent, type Component, type Id, type Project, type RotaFuga } from '@hestia/model';
import { wallFacesCached } from '../faces.ts';
import { distanciasAPartirDe, celulaDoPonto } from './caminhamento.ts';
import { notaPreventivo } from './notas.ts';
import { portasDoNivel, type PortaDoNivel } from './portas.ts';
import type { AvisoPreventivo } from './tipos.ts';

/*
 * ROTA DE FUGA (ficha M98): o usuário desenha a polilinha (mm, no nível) do ponto mais distante até a porta de saída; o programa
 * MEDE e CONFERE. Medida ao longo da polilinha, não em linha reta. Largura livre só pelas paredes: móveis não entram.
 * Códigos: `rota_acima_da_distancia`, `saida_estreita`, `rota_estreita` (valores em mm), `rota_atravessa_parede`, `rota_sem_saida`,
 * `saida_sem_placa`. Funções puras e sem lançar.
 */

export const FAMILIA_PLACA_SAIDA = 'fam_inc_placa_saida';
/** Distância máxima (mm), em planta, entre a porta de saída e a placa de saída. */
export const DISTANCIA_PLACA_SAIDA_MM = 2000;
/** Passo (m) de amostragem do atravessamento de parede. */
const PASSO_PAREDE = 0.05;
/** Passo (m) de amostragem da largura livre. */
const PASSO_LARGURA = 0.5;
/** Alcance (m) do raio que mede a distância até a parede de cada lado. */
const ALCANCE_RAIO = 30;

export interface MedidaRota {
  /** Comprimento ao longo da polilinha (mm). */
  comprimentoMm: number;
  atravessaParede: boolean;
  /** Só com `atravessaParede`: caminhamento mais curto a pé (mm) do início até a saída, quando existe. */
  alternativaMm?: number;
}

/** Pontos da rota em metros. */
export const pontosDaRotaEmMetros = (r: RotaFuga): Vec2[] => r.pontos.map(([x, y]) => ({ x: x / 1000, y: y / 1000 }));

/** Comprimento da polilinha (mm). */
export function comprimentoDaPolilinhaMm(pts: readonly Vec2[]): number {
  let t = 0;
  for (let i = 1; i < pts.length; i++) t += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  return t * 1000;
}

/** Amostras (ponto + direção do trecho) a cada `passo` m ao longo da polilinha, incluindo o último ponto. */
function amostrar(pts: readonly Vec2[], passo: number): { q: Vec2; d: Vec2 }[] {
  const out: { q: Vec2; d: Vec2 }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = Math.hypot(b.x - a.x, b.y - a.y);
    if (c < 1e-9) continue;
    const d = { x: (b.x - a.x) / c, y: (b.y - a.y) / c };
    const n = Math.max(1, Math.ceil(c / passo));
    for (let k = 0; k < n; k++) out.push({ q: { x: a.x + d.x * (k * c / n), y: a.y + d.y * (k * c / n) }, d });
    if (i === pts.length - 1) out.push({ q: b, d });
  }
  return out;
}

interface AneisDoNivel { aneis: { ring: Ring; minX: number; minY: number; maxX: number; maxY: number }[] }

function aneisDasParedes(p: Project, nivelId: Id): AneisDoNivel {
  const aneis = wallFacesCached(p, nivelId).map((w) => {
    const ring = w.outline;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const v of ring) { if (v.x < minX) minX = v.x; if (v.y < minY) minY = v.y; if (v.x > maxX) maxX = v.x; if (v.y > maxY) maxY = v.y; }
    return { ring, minX, minY, maxX, maxY };
  });
  return { aneis };
}

const dentroDeParede = (a: AneisDoNivel, q: Vec2): boolean => a.aneis.some((r) => q.x >= r.minX && q.x <= r.maxX && q.y >= r.minY && q.y <= r.maxY && pointInRing(q, r.ring));

const noVaoDePorta = (portas: readonly PortaDoNivel[], q: Vec2): boolean => portas.some((porta) => {
  const dx = q.x - porta.centro.x;
  const dy = q.y - porta.centro.y;
  return Math.abs(dx * porta.u.x + dy * porta.u.y) <= porta.vao / 2 + 0.02 && Math.abs(dx * porta.n.x + dy * porta.n.y) <= porta.espessura / 2 + 0.05;
});

/** A polilinha passa por dentro de uma parede fora do vão de uma porta? */
export function atravessaParedes(p: Project, nivelId: Id, pts: readonly Vec2[]): boolean {
  try {
    const aneis = aneisDasParedes(p, nivelId);
    const portas = portasDoNivel(p, nivelId);
    return amostrar(pts, PASSO_PAREDE).some(({ q }) => dentroDeParede(aneis, q) && !noVaoDePorta(portas, q));
  } catch {
    return false;
  }
}

/** Distância (m) do ponto, na direção `d`, até o primeiro lado de parede; Infinity se nada no alcance. */
function distanciaAteParede(a: AneisDoNivel, q: Vec2, d: Vec2): number {
  let melhor = Infinity;
  for (const r of a.aneis) {
    const ring = r.ring;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const p1 = ring[j]!;
      const p2 = ring[i]!;
      const ex = p2.x - p1.x;
      const ey = p2.y - p1.y;
      const den = d.x * ey - d.y * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((p1.x - q.x) * ey - (p1.y - q.y) * ex) / den;
      const u = ((p1.x - q.x) * d.y - (p1.y - q.y) * d.x) / den;
      if (t > 1e-6 && u >= 0 && u <= 1 && t < melhor) melhor = t;
    }
  }
  return melhor <= ALCANCE_RAIO ? melhor : Infinity;
}

/**
 * Menor largura livre (mm) entre paredes ao longo da rota, amostrada a cada 500 mm, medida na perpendicular ao trecho; só conta onde
 * há parede dos DOIS lados. Amostras dentro de parede (passagem de porta) e a menos de 0,6 m de porta ficam de fora. Móveis não entram.
 * `null` quando nenhuma amostra tem parede dos dois lados.
 */
export function larguraLivreMinimaMm(p: Project, nivelId: Id, pts: readonly Vec2[]): number | null {
  try {
    const aneis = aneisDasParedes(p, nivelId);
    const portas = portasDoNivel(p, nivelId);
    let menor = Infinity;
    for (const { q, d } of amostrar(pts, PASSO_LARGURA)) {
      if (dentroDeParede(aneis, q) || portas.some((x) => Math.hypot(q.x - x.centro.x, q.y - x.centro.y) < 0.6)) continue;
      const esq = distanciaAteParede(aneis, q, { x: -d.y, y: d.x });
      const dir = distanciaAteParede(aneis, q, { x: d.y, y: -d.x });
      if (Number.isFinite(esq) && Number.isFinite(dir) && esq + dir < menor) menor = esq + dir;
    }
    return Number.isFinite(menor) ? menor * 1000 : null;
  } catch {
    return null;
  }
}

/** Mede a rota: comprimento ao longo da polilinha e, se atravessa parede, a alternativa a pé pelo caminhamento. */
export function medirRota(p: Project, rotaId: Id): MedidaRota {
  const r = p.rotasFuga?.[rotaId];
  if (!r) return { comprimentoMm: 0, atravessaParede: false };
  const pts = pontosDaRotaEmMetros(r);
  const comprimentoMm = comprimentoDaPolilinhaMm(pts);
  const atravessaParede = atravessaParedes(p, r.nivelId, pts);
  if (!atravessaParede) return { comprimentoMm, atravessaParede };
  try {
    const fim = pts[pts.length - 1]!;
    const ini = pts[0]!;
    const g = distanciasAPartirDe(p, r.nivelId, [[fim.x, fim.y]]);
    const i = celulaDoPonto(g, ini.x, ini.y);
    const alt = i >= 0 ? g.dist[i]! : Infinity;
    return Number.isFinite(alt) ? { comprimentoMm, atravessaParede, alternativaMm: alt } : { comprimentoMm, atravessaParede };
  } catch {
    return { comprimentoMm, atravessaParede };
  }
}

/** Rotas do nível, em ordem estável por id. */
export const rotasDoNivel = (p: Project, nivelId: Id): RotaFuga[] =>
  Object.values(p.rotasFuga ?? {}).filter((r) => r.nivelId === nivelId).sort((a, b) => (a.id < b.id ? -1 : 1));

/** Confere as rotas de fuga do nível. Valores em mm. */
export function verificarRotasDeFuga(p: Project, nivelId: Id): AvisoPreventivo[] {
  const out: AvisoPreventivo[] = [];
  try {
    const distMax = notaPreventivo(p, 'incendio.fuga.distanciaMax');
    const saidaMin = notaPreventivo(p, 'incendio.fuga.larguraMinSaida');
    const rotaMin = notaPreventivo(p, 'incendio.fuga.larguraMinRota');
    const portas = portasDoNivel(p, nivelId);
    const placas = Object.values(p.elements).filter((e): e is Component => isComponent(e) && e.levelId === nivelId && e.familyId === FAMILIA_PLACA_SAIDA);
    for (const r of rotasDoNivel(p, nivelId)) {
      const aviso = (codigo: string, extra: Partial<AvisoPreventivo> = {}): void => void out.push({ codigo, nivelId, rotaId: r.id, ...extra });
      const m = medirRota(p, r.id);
      if (m.atravessaParede) aviso('rota_atravessa_parede', { ...(m.alternativaMm !== undefined ? { valor: Math.round(m.alternativaMm) } : {}) });
      const medida = m.atravessaParede && m.alternativaMm !== undefined ? m.alternativaMm : m.comprimentoMm;
      if (medida > distMax) aviso('rota_acima_da_distancia', { valor: Math.round(medida), limite: distMax });
      const largura = larguraLivreMinimaMm(p, nivelId, pontosDaRotaEmMetros(r));
      if (largura !== null && largura < rotaMin) aviso('rota_estreita', { valor: Math.round(largura), limite: rotaMin });
      const porta = r.saidaId !== undefined ? portas.find((x) => x.id === r.saidaId) : undefined;
      if (!porta) { aviso('rota_sem_saida'); continue; }
      if (porta.larguraMm < saidaMin) aviso('saida_estreita', { elementId: porta.id, valor: Math.round(porta.larguraMm), limite: saidaMin });
      if (!placas.some((q) => Math.hypot(q.x - porta.centro.x, q.y - porta.centro.y) * 1000 <= DISTANCIA_PLACA_SAIDA_MM)) aviso('saida_sem_placa', { elementId: porta.id, limite: DISTANCIA_PLACA_SAIDA_MM });
    }
  } catch {
    return out;
  }
  return out;
}
