import {
  hingeHeights,
  openingFamilyOf,
  openingHinges,
  openingLeafBottom,
  openingLintel,
  openingOptionSupport,
  openingSillBeam,
  type Opening,
  type OpeningType,
} from '@hestia/model';
import {
  SEM_CONTEXTO_PEDRA,
  resolverPeitorilDaAbertura,
  resolverSoleiraDaAbertura,
  type ContextoPedraAbertura,
} from './openingStoneContext.ts';
import {
  GAP,
  SIDELIGHT_MULLION,
  TRANSOM_BAR,
  addPart,
  box,
  innerT,
  leafZ,
  type Ctx,
} from './openingModelContext.ts';
import { addWindowLeaf, windowLayout, windowTransomApplies } from './openingModelWindowsNew.ts';
import type { OpeningPart, PartBox, PartMotion } from './openingModelTypes.ts';

/** Bandeiras laterais: vidro fixo de cada lado marcado, com montante entre ele e a folha. */
export function buildSidelights(c: Ctx): void {
  const s = c.sidelights;
  if (!s) return;
  // Bandeira lateral de janela só vale na janela fixa; nas demais famílias é ignorada (spec E3 §7).
  if (c.t.kind === 'window' && openingFamilyOf(c.t)?.id !== 'window_fixed') return;
  const base = innerT(c);
  const z0 = c.t.kind === 'window' ? (c.omitirLados?.base ? 0 : c.J) : 0;
  const z1 =
    c.t.kind === 'window'
      ? windowLayout(c).z1
      : c.transom
        ? Math.min(c.H - c.J, c.H - c.J - c.transom.height - TRANSOM_BAR)
        : c.omitirLados?.topo
          ? c.H
          : c.H - c.J;
  const body = { s0: c.Cd - c.D / 2, s1: c.Cd + c.D / 2 };
  if (s.left) {
    addPart(c, 'sidelight-glass-left', 'glass', 'glass', box(base.t0, base.t0 + s.width, c.Cd - c.G / 2, c.Cd + c.G / 2, z0, z1), { glassKind: c.t.glassKind });
    const m0 = base.t0 + s.width;
    addPart(c, 'sidelight-mullion-left', 'leaf', 'frame', box(m0, m0 + SIDELIGHT_MULLION, body.s0, body.s1, z0, z1));
  }
  if (s.right) {
    addPart(c, 'sidelight-glass-right', 'glass', 'glass', box(base.t1 - s.width, base.t1, c.Cd - c.G / 2, c.Cd + c.G / 2, z0, z1), { glassKind: c.t.glassKind });
    const m1 = base.t1 - s.width;
    addPart(c, 'sidelight-mullion-right', 'leaf', 'frame', box(m1 - SIDELIGHT_MULLION, m1, body.s0, body.s1, z0, z1));
  }
}

/**
 * Bandeira superior de janela (spec E3 §7): faixa fixa de altura `transom.height` acima de uma travessa do caixilho
 * (`J`) que a separa das folhas. `transom.fixed === false` vira uma folha maxim-ar pequena (kind 'top'). A bandeira
 * ocupa toda a largura interna; as folhas ficam abaixo dela no `windowLayout`.
 */
export function buildWindowTransom(c: Ctx): void {
  const tr = c.transom;
  if (!tr || !windowTransomApplies(c.t)) return;
  const l = windowLayout(c);
  if (!l.transom) return;
  const body = { s0: c.Cd - c.D / 2, s1: c.Cd + c.D / 2 };
  const { barZ0, barZ1, bandZ0, bandZ1, fixed } = l.transom;
  addPart(c, 'transom-bar', 'muntin', 'frame', box(l.fullT0, l.fullT1, body.s0, body.s1, barZ0, barZ1));
  if (fixed) {
    addPart(c, 'transom-glass', 'glass', 'glass', box(l.fullT0, l.fullT1, c.Cd - c.G / 2, c.Cd + c.G / 2, bandZ0, bandZ1), { glassKind: c.t.glassKind });
    return;
  }
  // Bandeira maxim-ar: folha pequena com folga em volta, girando no topo para o lado da abertura.
  let index = c.parts.reduce((mx, p) => (p.leaf !== undefined ? Math.max(mx, p.leaf) : mx), -1) + 1;
  for (const p of c.parts) {
    const m = /^(?:glass|leaf)-(\d+)/.exec(p.id);
    if (m) index = Math.max(index, Number(m[1]) + 1);
  }
  const t0 = l.fullT0 + GAP;
  const t1 = l.fullT1 - GAP;
  const z0 = bandZ0 + GAP;
  const z1 = bandZ1 - GAP;
  const motion: PartMotion = { kind: 'rotate', axis: 't', s: c.Cd, z: z1, sign: c.side };
  addWindowLeaf(c, index, t0, t1, z0, z1, c.Cd, motion);
  c.openings.push({
    leaf: index,
    kind: 'top',
    side: c.side,
    hingeT: 0,
    latchT: 0,
    pivot: { t: 0, s: c.Cd },
    radius: z1 - z0,
    z0,
    z1,
  });
}

/** Bandeira superior: na porta, travessa de material de folha e vidro fixo acima; não gera item de abertura. */
export function buildTransom(c: Ctx): void {
  if (c.t.kind === 'window') {
    buildWindowTransom(c);
    return;
  }
  const tr = c.transom;
  if (!tr) return;
  const inner = innerT(c);
  const barZ0 = c.H - c.J - tr.height - TRANSOM_BAR;
  const barZ1 = c.H - c.J - tr.height;
  addPart(c, 'transom-bar', 'leaf', 'leaf', box(inner.t0, inner.t1, c.Cd - c.L / 2, c.Cd + c.L / 2, barZ0, barZ1));
  addPart(c, 'transom-glass', 'glass', 'glass', box(inner.t0, inner.t1, c.Cd - c.G / 2, c.Cd + c.G / 2, barZ1, c.H - c.J), { glassKind: c.t.glassKind });
}

/** Peitoril saliente de janela: projeta além das faces (paredes ou batente) com orelhas e material de pedra. */
export function buildSillBoard(c: Ctx): void {
  const sill = resolverPeitorilDaAbertura(c.t, c.o, c.pedra);
  if (!sill) return;
  const sSpan = sill.depthMode === 'frame' ? c.D / 2 : c.thickness / 2;
  const half = sSpan + sill.projection;
  const overhang = sill.overhang;
  addPart(
    c,
    'sill-board',
    'sillBoard',
    'concrete',
    box(-c.hw - overhang, c.hw + overhang, -half, half, -sill.thickness, 0),
    sill.materialId ? { materialId: sill.materialId } : {},
  );
}

/** Verga e contraverga de concreto, com transpasse além do vão. */
export function buildLintelBeams(c: Ctx): void {
  const lintel = openingLintel(c.t);
  if (lintel) {
    addPart(c, 'lintel', 'lintel', 'concrete', box(-c.hw - lintel.over, c.hw + lintel.over, c.core.s0, c.core.s1, c.H, c.H + lintel.height));
  }
  const beam = openingSillBeam(c.t);
  if (beam) {
    addPart(c, 'sill-beam', 'sillBeam', 'concrete', box(-c.hw - beam.over, c.hw + beam.over, c.core.s0, c.core.s1, -beam.height, 0));
  }
}

/**
 * Faixa z da folha de giro, dupla, pivotante e correr: a face inferior sobe da soleira (quando há) pela folga inferior
 * (`leafUndercut`); o topo segue o da folha padrão.
 */
export function doorLeafZ(c: Ctx): { z0: number; z1: number } {
  return { z0: openingLeafBottom(c.t), z1: leafZ(c).z1 };
}

/**
 * Dobradiças na face do batente do lado da folha (peças fixas, fora do movimento). Só a família que a tabela marca
 * (giro e dupla); quantidade e alturas pelo tipo (`hinges`, padrão 3, a 0,25 m das bordas da folha).
 */
export function addHinges(c: Ctx, index: number, hingeT: number): void {
  if (!openingOptionSupport(openingFamilyOf(c.t)?.id).hinges) return;
  const lside = (c.leafSide === 'opposite' ? -c.side : c.side) as 1 | -1;
  const sFace = c.Cd + lside * (c.D / 2 - GAP);
  const z = doorLeafZ(c);
  // Sem batente (porta de vidro) a borda da folha coincide com o vão: a dobradiça não pode passar dele.
  const t = Math.max(-(c.hw - HINGE_HALF_T), Math.min(c.hw - HINGE_HALF_T, hingeT));
  hingeBoxes(t, sFace, lside, hingeHeights(openingHinges(c.t), z.z0, z.z1)).forEach((b, k) =>
    addPart(c, `hinge-${index}-${k}`, 'hinge', 'metal', b),
  );
}

/** Meia espessura (m) das peças de ferragem: dobradiça (na face da folha) e placa da fechadura. */
const HINGE_HALF_T = 0.006;
const HINGE_HALF_S = 0.004;
const HINGE_HALF_Z = 0.05;

export interface ThresholdBuildOpts {
  wallThickness?: number;
  o?: Pick<Opening, 'thresholdEnabled'>;
  pedra?: ContextoPedraAbertura;
}

/** Relevo sutil (2 mm) da soleira embutida acima do piso acabado: visualmente rente (degrau 0 para acessibilidade, abaixo da folga de 7 mm da folha), evita z-fighting e ambiguidade de picking com piso/laje coplanar em z = 0. */
const FLUSH_THRESHOLD_RELIEF = 0.002;
/** Projeção mínima (2 mm) em cada face quando `depthMode === 'wall'` para evitar faces coplanares com paredes adjacentes/inferiores. */
const WALL_THRESHOLD_PROUD = 0.002;

/**
 * Soleira de porta (peça fixa): prisma sob a folha. Suporta transpasse (orelhas), profundidade na parede inteira ou
 * só no batente, embutimento no piso (`flush`: topo em z = 0 sem degrau), regra automática (`external_or_floor_change`)
 * e material explícito de pedra.
 */
export function thresholdPart(t: OpeningType, hw: number, J: number, Cd: number, D: number, opts: ThresholdBuildOpts = {}): OpeningPart | null {
  if (!openingOptionSupport(openingFamilyOf(t)?.id).threshold) return null;
  const sill = resolverSoleiraDaAbertura(t, opts.o, opts.pedra ?? SEM_CONTEXTO_PEDRA);
  if (!sill) return null;
  const t0 = sill.overhang > 0 ? -hw - sill.overhang : -(hw - J);
  const t1 = sill.overhang > 0 ? hw + sill.overhang : hw - J;
  const s0 = sill.depthMode === 'wall' && opts.wallThickness ? -opts.wallThickness / 2 - WALL_THRESHOLD_PROUD : Cd - D / 2;
  const s1 = sill.depthMode === 'wall' && opts.wallThickness ? opts.wallThickness / 2 + WALL_THRESHOLD_PROUD : Cd + D / 2;
  const z0 = sill.flush ? -sill.thickness + FLUSH_THRESHOLD_RELIEF : 0;
  const z1 = sill.flush ? FLUSH_THRESHOLD_RELIEF : sill.thickness;
  return {
    id: 'threshold',
    role: 'threshold',
    material: 'concrete',
    box: box(t0, t1, s0, s1, z0, z1),
    ...(sill.materialId ? { materialId: sill.materialId } : {}),
  };
}

/**
 * Dobradiças como caixas pequenas centradas na junta batente/folha: `t` é o eixo da dobradiça (a borda da folha do lado
 * do batente), `sFace` a face da folha de onde ela sai e `dir` (±1) o lado de fora dessa face. Uma caixa por altura de `zs`.
 */
export function hingeBoxes(t: number, sFace: number, dir: 1 | -1, zs: number[]): PartBox[] {
  return zs.map((z) =>
    box(t - HINGE_HALF_T, t + HINGE_HALF_T, sFace - dir * HINGE_HALF_S, sFace + dir * HINGE_HALF_S, z - HINGE_HALF_Z, z + HINGE_HALF_Z),
  );
}


