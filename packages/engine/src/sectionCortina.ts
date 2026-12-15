/**
 * Parede cortina no corte e na elevação (ficha d10-cortina): a mesma grade resolvida do modelo (linhas, módulos,
 * perfis configuráveis/vidro estrutural, painéis e esquadrias) desenhada no plano da vista. Sem kernel pronto, as
 * esquadrias virtuais não entram, mas a grade, os perfis e os painéis continuam vindo do modelo (TS), para a prévia ser
 * o resultado. As esquadrias entram como `SectionOpening` virtual no mesmo desenho das esquadrias comuns, com o
 * símbolo de abertura em elevação.
 */
import { orientedRect, type Vec2 } from '@hestia/geom';
import {
  curtainPanelTypesOf,
  mullionEfetivo,
  mullionTypesOf,
  openingLineConvention,
  openingTypeById,
  resolverParede,
  retanguloDaRegiao,
  type CurtainSpec,
  type Id,
  type MullionType,
  type Project,
  type Wall,
  type WallType,
} from '@hestia/model';
import { esquadriasDaCortina, modeloDaEsquadriaCortina } from './cortinaEsquadrias.ts';
import { paredesCortina, zDaCortina } from './cortinaProjeto.ts';
import { pointAt } from './frame.ts';
import { frameOfWall } from './resolve.ts';
import { lineIntervals, rect, sectionFrame, type SectionLine } from './sectionGeom.ts';
import type { SectionBeyond, SectionLevelPart, SectionOpening } from './section.ts';

const EPS = 1e-6;

/** Papel de um papel de montante: escolhe o perfil efetivo do tipo para a largura/espessura da vista. */
function mullionDoPapel(p: Project, spec: CurtainSpec, papel: keyof CurtainSpec['mullions'], idLinha: Id | null | undefined): MullionType | null {
  if (idLinha === null) return null;
  if (idLinha !== undefined) {
    const tipo = mullionTypesOf(p)[idLinha];
    return tipo ?? null;
  }
  return mullionEfetivo(p, spec, papel);
}

interface Ctx {
  p: Project;
  line: SectionLine;
  length: number;
  d: Vec2;
  n: Vec2;
  cuts: SectionLevelPart['cuts'];
  beyond: SectionBeyond[];
  openings: SectionOpening[];
}

/** Projeta um ponto do mundo no eixo da vista (t) e na profundidade (n). */
function projetar(c: Ctx, q: Vec2): { t: number; depth: number } {
  const rx = q.x - c.line.a.x;
  const ry = q.y - c.line.a.y;
  return { t: rx * c.d.x + ry * c.d.y, depth: rx * c.n.x + ry * c.n.y };
}

/** Um retângulo da vista (t0..t1 x z0..z1) como `SectionBeyond` de um material. */
function beyondRet(c: Ctx, wallId: Id, materialId: Id, t0: number, t1: number, z0: number, z1: number, depth: number, layerIndex = 0): void {
  if (!(t1 - t0 > EPS) || !(z1 - z0 > EPS)) return;
  c.beyond.push({ wallId, materialId, layerIndex, depth: Math.max(0, depth), polygons: [[rect(t0, t1, z0, z1)]] });
}

/** Adiciona a cortina vista de frente (elevação ou vista paralela): painéis, montantes/travessas e esquadrias. */
function cortinaDeFrente(c: Ctx, p: Project, w: Wall, tipo: WallType & { family: 'curtain'; curtain: CurtainSpec }): void {
  const f = frameOfWall(p, w.id);
  const res = resolverParede(p, w);
  const zz = zDaCortina(p, w);
  if (!f || !res || !zz) return;
  const spec = tipo.curtain;
  const sMid = f.sMid;
  const pontoS = (s: number): Vec2 => pointAt(f, s, sMid);
  const projS = (s: number): { t: number; depth: number } => projetar(c, pontoS(s));
  const tDe = (s: number): number => projS(s).t;
  const dir = f.u.x * c.d.x + f.u.y * c.d.y;
  const ordenarT = (a: number, b: number): [number, number] => (a <= b ? [a, b] : [b, a]);
  const depthBase = projS(0).depth;
  if (depthBase < -EPS || depthBase > c.line.depth + EPS) return;
  const zBase = zz.z0;
  const paineis = curtainPanelTypesOf(p);
  const padrao = w.curtain?.defaultPanelTypeId ?? spec.defaultPanelTypeId;
  const aberturas = esquadriasDaCortina(p, w.levelId).filter((e) => e.wallId === w.id);
  const regiaoAbertura = new Set<string>();
  for (const e of aberturas) {
    if (e.celula.i >= 0 && e.celula.j >= 0 && e.celula.i < res.nu && e.celula.j < res.nv) {
      const rc = res.canon[e.celula.i * res.nv + e.celula.j];
      regiaoAbertura.add(`${rc}`);
    }
  }
  // Painéis por região (regiões retangulares; uma por célula canônica).
  const vistas = new Set<number>();
  for (let i = 0; i < res.nu; i++) {
    for (let j = 0; j < res.nv; j++) {
      const rc = res.canon[i * res.nv + j] as number;
      if (vistas.has(rc)) continue;
      vistas.add(rc);
      const r = retanguloDaRegiao(res, i, j);
      // O vão da esquadria não tem painel; a esquadria virtual desenha a folha/quadro/vidro.
      const chaveReg = `${rc}`;
      if (regiaoAbertura.has(chaveReg)) continue;
      const s0 = res.bu[r.i0] as number;
      const s1 = res.bu[r.i1 + 1] as number;
      const z0 = zBase + (res.bv[r.j0] as number);
      const z1 = zBase + (res.bv[r.j1 + 1] as number);
      const [t0, t1] = ordenarT(tDe(s0), tDe(s1));
      const painelOv = (w.curtain?.cells ?? []).find((e) => e.override.kind === 'panel' && res.canon[e.key.i * res.nv + e.key.j] === rc);
      const pnId = painelOv && painelOv.override.kind === 'panel' ? painelOv.override.panelTypeId : padrao;
      const pn = paineis[pnId];
      if (pn && pn.kind !== 'empty') beyondRet(c, w.id, pn.materialId, t0, t1, z0, z1, depthBase + 0.0002, 1);
    }
  }
  // Montantes verticais (eixo U) e travessas horizontais (eixo V): o perfil efetivo por papel, só nos trechos ativos.
  const removido = (axis: 'u' | 'v', idx: number, k: number): boolean =>
    res.segmentos.some((sg) => {
      if (sg.k !== k) return false;
      if ('added' in sg.line) {
        const linha = (axis === 'u' ? res.u : res.v)[idx];
        return linha?.added === sg.line.added;
      }
      if (sg.line.axis !== axis) return false;
      const alvo = (axis === 'u' ? res.geradasU : res.geradasV);
      const linha = (axis === 'u' ? res.u : res.v)[idx];
      const g = linha?.gerada;
      if (g === undefined) return false;
      const base = alvo[g];
      if (base === undefined) return false;
      return Math.abs(sg.line.pos - base / (axis === 'u' ? res.L : res.H)) < 1e-5;
    });
  // Verticais: índice idx em res.u (0..nu-2 são linhas internas; bordas à parte).
  const verticais: Array<{ idx: number; pos: number; papel: 'borderStart' | 'borderEnd' | 'interiorVertical'; id: Id | null | undefined }> = [
    { idx: -1, pos: 0, papel: 'borderStart', id: undefined },
    ...res.u.map((l, idx) => ({ idx, pos: l.pos, papel: 'interiorVertical' as const, id: l.montante })),
    { idx: res.u.length, pos: res.L, papel: 'borderEnd', id: undefined },
  ];
  for (const v of verticais) {
    const m = mullionDoPapel(p, spec, v.papel, v.id);
    if (!m) continue;
    const tC = tDe(v.pos);
    const largura = m.profile.width;
    const [t0, t1] = ordenarT(tC - largura / 2 * Math.max(0.2, Math.abs(dir)), tC + largura / 2 * Math.max(0.2, Math.abs(dir)));
    for (let j = 0; j < res.nv; j++) {
      if (removido('u', v.idx, j)) continue;
      if (v.idx >= 0 && v.idx < res.nu - 1) {
        const i0 = v.idx;
        if (res.canon[i0 * res.nv + j] === res.canon[(i0 + 1) * res.nv + j] && !removido('u', v.idx, j)) continue;
      }
      beyondRet(c, w.id, m.materialId, t0, t1, zBase + (res.bv[j] as number), zBase + (res.bv[j + 1] as number), depthBase, 0);
    }
  }
  const horizontais: Array<{ idx: number; pos: number; papel: 'borderBottom' | 'borderTop' | 'interiorHorizontal'; id: Id | null | undefined }> = [
    { idx: -1, pos: 0, papel: 'borderBottom', id: undefined },
    ...res.v.map((l, idx) => ({ idx, pos: l.pos, papel: 'interiorHorizontal' as const, id: l.montante })),
    { idx: res.v.length, pos: res.H, papel: 'borderTop', id: undefined },
  ];
  for (const h of horizontais) {
    const m = mullionDoPapel(p, spec, h.papel, h.id);
    if (!m) continue;
    const zC = zBase + h.pos;
    const largura = m.profile.width;
    for (let i = 0; i < res.nu; i++) {
      if (removido('v', h.idx, i)) continue;
      if (h.idx >= 0 && h.idx < res.nv - 1) {
        const j0 = h.idx;
        if (res.canon[i * res.nv + j0] === res.canon[i * res.nv + j0 + 1]) continue;
      }
      const [t0, t1] = ordenarT(tDe(res.bu[i] as number), tDe(res.bu[i + 1] as number));
      beyondRet(c, w.id, m.materialId, t0, t1, zC - largura / 2, zC + largura / 2, depthBase, 0);
    }
  }
  // Esquadrias virtuais: mesmo `SectionOpening` das esquadrias comuns (peças + símbolo de abertura em elevação).
  for (const e of aberturas) {
    const opt = openingTypeById(p, e.opening.typeId);
    if (!opt) continue;
    const g = e.geometria;
    const foot = orientedRect(g.center.x, g.center.y, g.u.x, g.u.y, g.width / 2, Math.max(g.thickness / 2, 0.001));
    const crossing = lineIntervals([foot], c.line.a, c.d, c.n).some(([t0, t1]) => t1 > -EPS && t0 < c.length + EPS);
    const along = (q: Vec2): number => (q.x - c.line.a.x) * c.d.x + (q.y - c.line.a.y) * c.d.y;
    const dist = (q: Vec2): number => (q.x - c.line.a.x) * c.n.x + (q.y - c.line.a.y) * c.n.y;
    const t0 = Math.max(0, Math.min(...foot.map(along)));
    const t1 = Math.min(c.length, Math.max(...foot.map(along)));
    if (!(t1 - t0 > EPS)) continue;
    const z0 = e.baseZ + g.sill;
    const z1 = z0 + g.height;
    const depth = Math.max(0, Math.min(...foot.map(dist)));
    const du = c.d.x * g.u.x + c.d.y * g.u.y;
    const dn = c.d.x * g.n.x + c.d.y * g.n.y;
    c.openings.push({
      openingId: e.id,
      kind: e.opening.kind,
      t0,
      t1,
      z0,
      z1,
      depth,
      cut: crossing,
      polygons: [[rect(t0, t1, z0, z1)]],
      model: modeloDaEsquadriaCortina(p, e),
      openingLine: openingLineConvention(p),
      viewSide: du >= 0 ? -1 : 1,
      sSign: dn >= 0 ? 1 : -1,
      cutT: (c.line.a.x - g.center.x) * g.u.x + (c.line.a.y - g.center.y) * g.u.y,
      frameMaterialId: opt.frameMaterialId,
      glassMaterialId: opt.glassMaterialId,
      ...(opt.leafMaterialId ? { leafMaterialId: opt.leafMaterialId } : {}),
      ...(opt.glassKind ? { glassKind: opt.glassKind } : {}),
      ...(opt.hardwareMaterialId ? { hardwareMaterialId: opt.hardwareMaterialId } : {}),
    });
  }
}

/** Cortina cortada de lado (seção transversal): espessura do sistema, painéis e travessas na cota do corte. */
function cortinaDeLado(c: Ctx, p: Project, w: Wall, tipo: WallType & { family: 'curtain'; curtain: CurtainSpec }): void {
  const f = frameOfWall(p, w.id);
  const res = resolverParede(p, w);
  const zz = zDaCortina(p, w);
  if (!f || !res || !zz) return;
  const c0 = pointAt(f, 0, f.sMid);
  // Interseção da linha da cortina com a linha do corte (em planta).
  const den = c.d.x * f.u.y - c.d.y * f.u.x;
  if (Math.abs(den) < 1e-7) return;
  const rx = c0.x - c.line.a.x;
  const ry = c0.y - c.line.a.y;
  const tHit = (rx * f.u.y - ry * f.u.x) / den;
  const sHit = (rx * c.d.y - ry * c.d.x) / den; // ao longo de f.u
  if (tHit < -EPS || tHit > c.length + EPS || sHit < -EPS || sHit > res.L + EPS) return;
  const dDotN = Math.abs(c.d.x * f.n.x + c.d.y * f.n.y) || 1;
  const meia = tipo.curtain.depth / 2 / dDotN;
  const t0 = Math.max(0, tHit - meia);
  const t1 = Math.min(c.length, tHit + meia);
  const zBase = zz.z0;
  const spec = tipo.curtain;
  const paineis = curtainPanelTypesOf(p);
  const padrao = w.curtain?.defaultPanelTypeId ?? spec.defaultPanelTypeId;
  // Coluna atingida pelo corte (célula) para saber painel/abertura; o corte fica no plano médio da cortina.
  const iCell = Math.max(0, Math.min(res.nu - 1, res.bu.findIndex((b, k) => k < res.nu && sHit >= b && sHit <= (res.bu[k + 1] as number))));
  for (let j = 0; j < res.nv; j++) {
    const z0 = zBase + (res.bv[j] as number);
    const z1 = zBase + (res.bv[j + 1] as number);
    const rc = res.canon[iCell * res.nv + j];
    const temAbert = (w.curtain?.cells ?? []).some((e) => e.override.kind === 'opening' && res.canon[e.key.i * res.nv + e.key.j] === rc);
    if (temAbert) continue;
    const pnId = (() => {
      const ov = (w.curtain?.cells ?? []).find((e) => e.override.kind === 'panel' && res.canon[e.key.i * res.nv + e.key.j] === rc);
      return ov && ov.override.kind === 'panel' ? ov.override.panelTypeId : padrao;
    })();
    const pn = paineis[pnId];
    if (!pn || pn.kind === 'empty') continue;
    c.cuts.push({ materialId: pn.materialId, polygon: [rect(t0, t1, z0, z1)], origin: { wallId: w.id } });
  }
  // Travessas horizontais cortadas (perfil inteiro na espessura do sistema).
  const mh = mullionEfetivo(p, spec, 'interiorHorizontal');
  const mb = mullionEfetivo(p, spec, 'borderBottom');
  const mt = mullionEfetivo(p, spec, 'borderTop');
  for (let j = 0; j < res.nv; j++) {
    const z = zBase + (res.bv[j] as number);
    const m = j === 0 ? mb : j === res.nv - 1 ? mt : mh;
    if (!m) continue;
    const z0 = Math.max(zBase, z - m.profile.width / 2);
    const z1 = Math.min(zBase + zz.height, z + m.profile.width / 2);
    c.cuts.push({ materialId: m.materialId, polygon: [rect(t0, t1, z0, z1)], origin: { wallId: w.id } });
  }
}

/** Parte da seção/elevação das paredes cortina do nível. */
export function sectionOfCortina(p: Project, levelId: Id, line: SectionLine): Pick<SectionLevelPart, 'cuts' | 'beyond' | 'openings' | 'zMin' | 'zMax'> {
  const cuts: SectionLevelPart['cuts'] = [];
  const beyond: SectionBeyond[] = [];
  const openings: SectionOpening[] = [];
  const { length, d, n } = sectionFrame(line);
  let zMin = Infinity;
  let zMax = -Infinity;
  const cortinas = paredesCortina(p).filter((pc) => pc.wall.levelId === levelId);
  if (length < EPS) return { cuts, beyond, openings, zMin: 0, zMax: 0 };
  for (const pc of cortinas) {
    const w = pc.wall;
    const tipo = pc.tipo;
    const f = frameOfWall(p, w.id);
    const zz = zDaCortina(p, w);
    if (!f || !zz) continue;
    const c: Ctx = { p, line, length, d, n, cuts, beyond, openings };
    const dotU = f.u.x * d.x + f.u.y * d.y;
    const z0 = zz.z0;
    const z1 = zz.z0 + zz.height;
    if (Math.abs(dotU) >= 0.7) {
      cortinaDeFrente(c, p, w, tipo);
      zMin = Math.min(zMin, z0); zMax = Math.max(zMax, z1);
    } else {
      cortinaDeLado(c, p, w, tipo);
      zMin = Math.min(zMin, z0); zMax = Math.max(zMax, z1);
    }
  }
  return { cuts, beyond, openings, zMin: Number.isFinite(zMin) ? zMin : Infinity, zMax: Number.isFinite(zMax) ? zMax : -Infinity };
}
