import type { Vec2 } from '@hestia/geom';
import { isComponent, levelElevation, type Component, type Id, type Project } from '@hestia/model';
import type { SnapPoint } from './infer.ts';
import type { SectionSnapSegment } from './sectionSnapIndex.ts';
import { ligacoesAbertas, type LigacaoAberta } from './tuboApoio.ts';
import { extremosDoTubo, type ExtremosTubo } from './tuboGeometria.ts';
import { DOMINIOS_DE_TUBO } from './tuboOrigem.ts';
import type { PreviewItem, ToolEnv } from './types.ts';

export { pontoDoTresD, type ModoPonto3D, type Raio3D, type ResultadoPonto3D, type SuperficieHit3D } from './planoTresD.ts';

/*
 * Plano de trabalho da vista de corte/elevação (M20): converte ponteiro (t, z) <-> mundo 3D usando apenas a geometria
 * da linha do corte (`section.line`), sem depender do cache de polígonos do worker (`section.result()`).
 */

export interface QuadroVista {
  a: Vec2;
  b: Vec2;
  length: number;
  depth: number;
  d: Vec2;
  n: Vec2;
  elevation: boolean;
}

export interface PontoDaVista {
  x: number;
  y: number;
  z: number;
  mundo: [number, number, number];
  t: number;
  prof: number;
  emSecao: boolean;
  portaSnap?: LigacaoAberta;
}

export interface OpcoesPontoDaVista {
  profundidadePadrao?: number;
  ultimoPonto?: readonly [number, number, number];
  toleranciaM?: number;
  excluirCompId?: Id;
}

const EPS = 1e-9;

/** Monta o referencial ortonormal `(d, n)` da vista: `t` ao longo de `a -> b`, `prof` ao longo da profundidade `n`. */
export function quadroDaVista(line: { a: Vec2; b: Vec2; depth: number }, elevation = false): QuadroVista {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const length = Math.hypot(dx, dy);
  const k = length > EPS ? length : 1;
  const d = { x: dx / k, y: dy / k };
  const n = { x: -d.y, y: d.x };
  return { a: line.a, b: line.b, length, depth: line.depth, d, n, elevation };
}

/** Projeta ponto 3D do mundo `[x, y, z]` em `(t, z, prof)` da vista. */
export function mundoParaVista(q: QuadroVista, p: readonly [number, number, number]): { t: number; z: number; prof: number } {
  const dx = (p[0] ?? 0) - q.a.x;
  const dy = (p[1] ?? 0) - q.a.y;
  return {
    t: dx * q.d.x + dy * q.d.y,
    z: p[2] ?? 0,
    prof: dx * q.n.x + dy * q.n.y,
  };
}

/** Reconstroi coordenada 3D no mundo `[x, y, z]` a partir de `(t, z, prof)`. */
export function vistaParaMundo(q: QuadroVista, t: number, z: number, prof = 0): [number, number, number] {
  return [
    q.a.x + q.d.x * t + q.n.x * prof,
    q.a.y + q.d.y * t + q.n.y * prof,
    z,
  ];
}

function dentroDoAlcance(q: QuadroVista, t: number, prof: number, margem = 0.05): boolean {
  return t >= -margem && t <= q.length + margem && prof >= -margem && prof <= q.depth + margem;
}

function profundidadeDaSelecao(env: ToolEnv, q: QuadroVista): number | undefined {
  const p = env.project();
  for (const id of env.selection()) {
    const el = p.elements[id];
    if (!isComponent(el)) continue;
    const elev = levelElevation(p, el.levelId);
    const mv = mundoParaVista(q, [el.x, el.y, el.z + elev]);
    if (dentroDoAlcance(q, mv.t, mv.prof, 0.25)) return mv.prof;
  }
  return undefined;
}

/** Profundidade ativa para cliques livres em corte (0 no plano) ou elevação (seleção / barra / último ponto). */
export function profundidadeAtivaNaVista(env: ToolEnv, q: QuadroVista, opts?: OpcoesPontoDaVista): number {
  if (opts?.profundidadePadrao !== undefined && Number.isFinite(opts.profundidadePadrao)) return opts.profundidadePadrao;
  const campo = env.options().vistaProfundidade;
  if (typeof campo === 'number' && Number.isFinite(campo)) return campo;
  if (q.elevation) {
    const selProf = profundidadeDaSelecao(env, q);
    if (selProf !== undefined) return selProf;
  }
  if (opts?.ultimoPonto) {
    const mv = mundoParaVista(q, opts.ultimoPonto);
    if (Number.isFinite(mv.prof)) return mv.prof;
  }
  return q.elevation ? Math.min(q.depth * 0.5, 1) : 0;
}

interface TuboVista {
  c: Component;
  ext: ExtremosTubo;
  a: { t: number; z: number; prof: number };
  b: { t: number; z: number; prof: number };
}

function tubosVisiveisNaVista(p: Project, q: QuadroVista, hidden?: ReadonlySet<Id>): TuboVista[] {
  const out: TuboVista[] = [];
  for (const e of Object.values(p.elements)) {
    if (!isComponent(e) || hidden?.has(e.id)) continue;
    const cat = p.componentFamilies?.[e.familyId]?.categoria;
    if (cat !== 'tubulacao' && cat !== 'eletroduto') continue;
    const ext = extremosDoTubo(p, e);
    if (!ext) continue;
    const a = mundoParaVista(q, ext.a);
    const b = mundoParaVista(q, ext.b);
    const profMin = Math.min(a.prof, b.prof);
    const profMax = Math.max(a.prof, b.prof);
    const tMin = Math.min(a.t, b.t);
    const tMax = Math.max(a.t, b.t);
    if (profMax < -0.05 || profMin > q.depth + 0.05) continue;
    if (tMax < -0.05 || tMin > q.length + 0.05) continue;
    out.push({ c: e, ext, a, b });
  }
  return out;
}

function pontoProximoEmTuboNaVista(p: Project, q: QuadroVista, tz: Vec2, tol: number, hidden?: ReadonlySet<Id>, excluirId?: Id): { prof: number; d: number } | null {
  let melhorProf = 0;
  let melhorD = Infinity;
  for (const tv of tubosVisiveisNaVista(p, q, hidden)) {
    if (excluirId && tv.c.id === excluirId) continue;
    const dt = tv.b.t - tv.a.t;
    const dz = tv.b.z - tv.a.z;
    const len2 = dt * dt + dz * dz;
    const u = len2 > EPS ? Math.max(0, Math.min(1, ((tz.x - tv.a.t) * dt + (tz.y - tv.a.z) * dz) / len2)) : 0;
    const pt = tv.a.t + u * dt;
    const pz = tv.a.z + u * dz;
    const d = Math.hypot(tz.x - pt, tz.y - pz);
    if (d <= tol && d < melhorD) {
      melhorD = d;
      melhorProf = tv.a.prof + u * (tv.b.prof - tv.a.prof);
    }
  }
  return melhorD <= tol ? { prof: melhorProf, d: melhorD } : null;
}

/**
 * Converte ponteiro `(t, z)` na vista de corte/elevação em ponto 3D do mundo `{ x, y, z }`.
 * Em planta (sem `section()?.line`), devolve o próprio ponteiro em Z padrão.
 */
export function pontoDaVista(env: ToolEnv, ponteiro: Vec2, opts: OpcoesPontoDaVista = {}): PontoDaVista {
  const sec = env.section?.();
  if (!sec?.line) {
    const z = opts.ultimoPonto?.[2] ?? levelElevation(env.project(), env.levelId());
    return { x: ponteiro.x, y: ponteiro.y, z, mundo: [ponteiro.x, ponteiro.y, z], t: ponteiro.x, prof: 0, emSecao: false };
  }
  const q = quadroDaVista(sec.line, sec.elevation);
  const p = env.project();
  const hidden = sec.hidden?.();
  const tol = opts.toleranciaM ?? Math.max(0.05, 10 * env.metersPerPixel());

  let portaSnap: LigacaoAberta | undefined;
  let melhorD = Infinity;
  for (const ab of ligacoesAbertas(p)) {
    if (hidden?.has(ab.componentId) || (opts.excluirCompId && ab.componentId === opts.excluirCompId)) continue;
    if (!DOMINIOS_DE_TUBO.has(ab.lig.dominio)) continue;
    const mv = mundoParaVista(q, ab.lig.posicaoMundo);
    if (!dentroDoAlcance(q, mv.t, mv.prof)) continue;
    const d = Math.hypot(mv.t - ponteiro.x, mv.z - ponteiro.y);
    if (d <= tol && d < melhorD) {
      melhorD = d;
      portaSnap = ab;
    }
  }
  if (portaSnap) {
    const [wx, wy, wz] = portaSnap.lig.posicaoMundo;
    const mv = mundoParaVista(q, portaSnap.lig.posicaoMundo);
    return { x: wx, y: wy, z: wz, mundo: [wx, wy, wz], t: mv.t, prof: mv.prof, emSecao: true, portaSnap };
  }

  const eixo = pontoProximoEmTuboNaVista(p, q, ponteiro, tol, hidden, opts.excluirCompId);
  const prof = eixo ? eixo.prof : profundidadeAtivaNaVista(env, q, opts);
  const mundo = vistaParaMundo(q, ponteiro.x, ponteiro.y, prof);
  return { x: mundo[0], y: mundo[1], z: mundo[2], mundo, t: ponteiro.x, prof, emSecao: true };
}

interface SnapsMepCache {
  points: SnapPoint[];
  segments: SectionSnapSegment[];
}

const SNAPS_MEP_CACHE = new WeakMap<Project['elements'], Map<string, SnapsMepCache>>();

/** Snaps de portas livres e eixos de tubos MEP projetados em `(t, z)`, memoizados por identidade de `elements`. */
export function snapsMepNaVista(
  p: Project,
  line: { a: Vec2; b: Vec2; depth: number },
  hidden?: ReadonlySet<Id>,
): SnapsMepCache {
  const chave = `${line.a.x.toFixed(4)},${line.a.y.toFixed(4)},${line.b.x.toFixed(4)},${line.b.y.toFixed(4)},${line.depth.toFixed(4)}`; // units-ok: chave interna de cache
  let porVista = SNAPS_MEP_CACHE.get(p.elements);
  if (!porVista) SNAPS_MEP_CACHE.set(p.elements, (porVista = new Map()));
  let bruto = porVista.get(chave);
  if (!bruto) {
    const q = quadroDaVista(line);
    const points: SnapPoint[] = [];
    const segments: SectionSnapSegment[] = [];
    for (const ab of ligacoesAbertas(p)) {
      const mv = mundoParaVista(q, ab.lig.posicaoMundo);
      if (!dentroDoAlcance(q, mv.t, mv.prof)) continue;
      points.push({ x: mv.t, y: mv.z, kind: 'endpoint', hostId: ab.componentId });
    }
    for (const tv of tubosVisiveisNaVista(p, q)) {
      const a = { x: tv.a.t, y: tv.a.z };
      const b = { x: tv.b.t, y: tv.b.z };
      points.push({ x: a.x, y: a.y, kind: 'endpoint', hostId: tv.c.id }, { x: b.x, y: b.y, kind: 'endpoint', hostId: tv.c.id });
      if (Math.hypot(b.x - a.x, b.y - a.y) > EPS) {
        points.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, kind: 'midpoint', hostId: tv.c.id });
        segments.push({ a, b, hostId: tv.c.id, kind: 'nearest' });
      }
    }
    if (porVista.size >= 8) porVista.clear();
    bruto = { points, segments };
    porVista.set(chave, bruto);
  }
  if (!hidden || hidden.size === 0) return bruto;
  return {
    points: bruto.points.filter((pt) => !pt.hostId || !hidden.has(pt.hostId)),
    segments: bruto.segments.filter((s) => !s.hostId || !hidden.has(s.hostId)),
  };
}

/** Converte um item de prévia 2D `(x, y)` numa cota `z` fixa para `(t, z)` na vista (para halos/etiquetas). */
export function projetarItemPlanoNaVista(q: QuadroVista, item: PreviewItem, z: number): PreviewItem {
  const proj = (pt: Vec2): Vec2 => {
    const mv = mundoParaVista(q, [pt.x, pt.y, z]);
    return { x: mv.t, y: mv.z };
  };
  if (item.kind === 'line') return { ...item, a: proj(item.a), b: proj(item.b) };
  if (item.kind === 'polygon') return { ...item, ring: item.ring.map(proj) };
  if (item.kind === 'point' || item.kind === 'sectionHandle') return { ...item, at: proj(item.at) };
  if (item.kind === 'sectionLine') return { ...item, a: proj(item.a), b: proj(item.b), ...(item.vertices ? { vertices: item.vertices.map(proj) } : {}) };
  if (item.kind === 'label') return { ...item, at: proj(item.at) };
  return item;
}
