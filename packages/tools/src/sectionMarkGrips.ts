import { dist, type Vec2 } from '@hestia/geom';
import {
  formatQuantity,
  insertSectionJog,
  sectionJogsOf,
  sectionLabelOf,
  sectionPath,
  sectionPathLengthPoints,
  sectionPoints,
  sectionViewIssue,
  SECTION_MIN_LENGTH,
  unitsOf,
  updateSectionJog,
  type Id,
  type Project,
  type SectionJogInfo,
  type SectionView,
} from '@hestia/model';
import type { GripHold } from './selectGrips.ts';
import { langOf, t as translate } from './i18n.ts';
import type { PreviewItem, ToolEnv } from './types.ts';

/** Alça da linha de corte/elevação: ponta `a`/`b`, vértice intermediário ou salto (inserir/remover/mover). */
export type SectionMarkGrip =
  | { id: Id; kind: 'end'; end: 'a' | 'b'; at: Vec2 }
  | { id: Id; kind: 'vertex'; index: number; at: Vec2 }
  | { id: Id; kind: 'jog'; segment: number; at: Vec2; jog: SectionJogInfo | null };

/** Vistas selecionadas cuja marca está visível na planta. */
const selectedMarks = (p: Project, ids: Id[]): SectionView[] => p.views.filter((v) => ids.includes(v.id) && v.mark?.visible !== false);

const atFraction = (a: Vec2, b: Vec2, f: number): Vec2 => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });

function candidatesOf(p: Project, v: SectionView): SectionMarkGrip[] {
  const path = sectionPath(p, v);
  const out: SectionMarkGrip[] = [];
  const a = path[0]!, b = path[path.length - 1]!;
  out.push({ id: v.id, kind: 'end', end: 'a', at: a }, { id: v.id, kind: 'end', end: 'b', at: b });
  (v.vertices ?? []).forEach((at, index) => out.push({ id: v.id, kind: 'vertex', index, at: { ...at } }));
  const jogs = sectionJogsOf(a, b, v.vertices);
  for (const jog of jogs) out.push({ id: v.id, kind: 'jog', segment: jog.offsetSegment, at: jog.center, jog });
  // Alças de inserir salto: nas frações 1/4 e 3/4 de cada trecho fora de um salto existente (o meio continua sendo
  // agarrado para mover a linha inteira, como antes).
  for (let i = 0; i + 1 < path.length; i++) {
    const p0 = path[i]!, p1 = path[i + 1]!;
    if (dist(p0, p1) < 2 * SECTION_MIN_LENGTH) continue;
    if (jogs.some((j) => i >= j.vertexStart && i <= j.vertexStart + 4)) continue;
    out.push(
      { id: v.id, kind: 'jog', segment: i, at: atFraction(p0, p1, 0.25), jog: null },
      { id: v.id, kind: 'jog', segment: i, at: atFraction(p0, p1, 0.75), jog: null },
    );
  }
  return out;
}

/** Alça (ponta, vértice ou salto) de uma das vistas `ids` sob o cursor, ou null. */
export function sectionMarkGripAt(p: Project, ids: Id[], at: Vec2, mpp: number): SectionMarkGrip | null {
  const tol = 9 * mpp;
  for (const v of selectedMarks(p, ids)) {
    const candidates = candidatesOf(p, v);
    let best: SectionMarkGrip | null = null;
    let bestD = Infinity;
    for (const c of candidates) {
      const d = dist(c.at, at);
      if (d > tol || d >= bestD) continue;
      // Ponta e vértice ganham empate sobre o salto; a ponta tem a prioridade histórica.
      const prio = c.kind === 'end' ? 0 : c.kind === 'vertex' ? 1 : 2;
      const bestPrio = best === null ? 3 : best.kind === 'end' ? 0 : best.kind === 'vertex' ? 1 : 2;
      if (prio > bestPrio && best !== null) continue;
      best = c;
      bestD = d;
    }
    if (best) return best;
  }
  return null;
}

/** Alças desenhadas: pontas (pontos, como antes) e alças de vértice/salto. */
export function sectionMarkHandlePreview(p: Project, ids: Id[]): PreviewItem[] {
  return selectedMarks(p, ids).flatMap((v) => {
    const path = sectionPath(p, v);
    const out: PreviewItem[] = [
      { kind: 'point', at: path[0]! },
      { kind: 'point', at: path[path.length - 1]! },
    ];
    (v.vertices ?? []).forEach((at) => out.push({ kind: 'sectionHandle', at: { ...at } }));
    for (const c of candidatesOf(p, v)) if (c.kind === 'jog') out.push({ kind: 'sectionHandle', at: c.at });
    return out;
  });
}

/** Um passo de desfazer: grava a geometria da linha (pontas, vértices e referências). */
function commitPath(env: Pick<ToolEnv, 'exec'>, view: SectionView, patch: { a?: Vec2; b?: Vec2; vertices?: Vec2[]; refs?: SectionView['refs'] }): boolean {
  const next: SectionView = {
    ...view,
    ...patch,
    ...(patch.vertices !== undefined ? { vertices: patch.vertices.length > 0 ? patch.vertices : undefined } : {}),
  };
  const issue = sectionViewIssue(next);
  if (issue) {
    return false;
  }
  env.exec({ type: 'updateView', id: view.id, patch: patch.vertices !== undefined ? { ...patch, vertices: patch.vertices.length > 0 ? patch.vertices : undefined } : patch });
  return true;
}

/**
 * Grava só a ponta `end` em `to`, num único comando (um passo de desfazer). Como o `setA`/`setB` do painel de
 * propriedades, a ponta movida perde a associação com a parede (`refs`); a outra ponta, e a associação dela, ficam.
 */
export function moveSectionMarkEnd(env: Pick<ToolEnv, 'exec'>, view: SectionView, end: 'a' | 'b', to: Vec2): void {
  const refs = view.refs ? { ...view.refs, [end]: undefined } : undefined;
  env.exec({ type: 'updateView', id: view.id, patch: { [end]: to, refs } });
}

function linePreview(v: SectionView, path: Vec2[], u: ReturnType<typeof unitsOf>): PreviewItem[] {
  const a = path[0]!, b = path[path.length - 1]!;
  const vertices = path.slice(1, -1);
  return [
    { kind: 'sectionLine', a, b, ...(vertices.length > 0 ? { vertices } : {}), dashed: true, label: sectionLabelOf(v), elevation: v.kind === 'elevation' },
    { kind: 'label', at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, text: formatQuantity(u, 'length', sectionPathLengthPoints(path)) },
  ];
}

/** Alça de ponta/vértice/salto da linha de corte/elevação: prévia ao vivo e gravação em um passo ao soltar. */
export function sectionMarkHold(env: ToolEnv, g: SectionMarkGrip): GripHold {
  let point: Vec2 = g.at;
  const viewOf = (): SectionView | undefined => env.project().views.find((v) => v.id === g.id);
  if (g.kind === 'end') return endHold(env, g, viewOf);
  return {
    at: g.at,
    keepsFocus: false,
    drag(_p, snap) {
      const v = viewOf();
      if (!v) return [];
      const pathNow = sectionPath(env.project(), v);
      const a = pathNow[0]!, b = pathNow[pathNow.length - 1]!;
      point = snap({});
      const u = unitsOf(env.project());
      if (g.kind === 'vertex') {
        const vertices = (v.vertices ?? []).map((q) => ({ ...q }));
        if (g.index < 0 || g.index >= vertices.length) return [];
        vertices[g.index] = point;
        return linePreview(v, [a, ...vertices, b], u);
      }
      if (g.jog) {
        const vertices = updateSectionJog(a, b, v.vertices ?? [], g.jog.vertexStart, point) ?? [];
        return linePreview(v, [a, ...vertices, b], u);
      }
      const vertices = insertSectionJog(a, b, v.vertices, g.segment, point);
      return vertices ? linePreview(v, [a, ...vertices, b], u) : [];
    },
    release() {
      if (dist(point, g.at) <= 1e-6) return;
      const v = viewOf();
      if (!v) return;
      const pathNow = sectionPath(env.project(), v);
      const a = pathNow[0]!, b = pathNow[pathNow.length - 1]!;
      let vertices: Vec2[] | null = null;
      if (g.kind === 'vertex') {
        vertices = (v.vertices ?? []).map((q) => ({ ...q }));
        if (g.index < 0 || g.index >= vertices.length) return;
        vertices[g.index] = point;
      } else if (g.kind === 'jog') {
        vertices = g.jog
          ? updateSectionJog(a, b, v.vertices ?? [], g.jog.vertexStart, point)
          : insertSectionJog(a, b, v.vertices, g.segment, point);
      }
      if (!vertices) return;
      if (!commitPath(env, v, { vertices })) {
        env.say(translate(langOf(env), 'tl_msg_section_zero_grip'));
      }
    },
  };
}

function endHold(
  env: ToolEnv,
  g: Extract<SectionMarkGrip, { kind: 'end' }>,
  viewOf: () => SectionView | undefined,
): GripHold {
  let point: Vec2 = g.at;
  return {
    at: g.at,
    keepsFocus: false,
    drag(_p, snap) {
      const v = viewOf();
      if (!v) return [];
      const pts = sectionPoints(env.project(), v);
      const other = g.end === 'a' ? pts.b : pts.a;
      point = snap({ from: other });
      const a = g.end === 'a' ? point : pts.a;
      const b = g.end === 'b' ? point : pts.b;
      const u = unitsOf(env.project());
      const vertices = v.vertices ?? [];
      return [
        { kind: 'sectionLine', a, b, ...(vertices.length > 0 ? { vertices } : {}), dashed: true, label: sectionLabelOf(v), elevation: v.kind === 'elevation' },
        { kind: 'label', at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, text: formatQuantity(u, 'length', dist(a, b)) },
      ];
    },
    release() {
      if (dist(point, g.at) <= 1e-6) return;
      const v = viewOf();
      if (!v) return;
      const pts = sectionPoints(env.project(), v);
      const other = g.end === 'a' ? pts.b : pts.a;
      if (dist(point, other) < SECTION_MIN_LENGTH) {
        env.say(translate(langOf(env), 'tl_msg_section_zero_grip'));
        return;
      }
      moveSectionMarkEnd(env, v, g.end, point);
    },
  };
}
