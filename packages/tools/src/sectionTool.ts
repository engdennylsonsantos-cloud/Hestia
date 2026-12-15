import { contextoDeTraco } from './desenhoPolilinha.ts';
import { dist, mid, type Vec2 } from '@hestia/geom';
import { formatQuantity, sectionPathLengthPoints, unitsOf, type ResolvedUnits, type SectionView } from '@hestia/model';
import { endRefAt } from './annotationPick.ts';
import { ToolBase, makeId } from './base.ts';
import type { PointerInfo } from './types.ts';

/** Profundidade padrão do corte: quanto do modelo fica visível além do plano. */
export const DEFAULT_SECTION_DEPTH = 6;

const fmt = (u: ResolvedUnits, m: number): string => formatQuantity(u, 'length', m);

/** Próximo nome livre "Corte A", "Corte B"… (depois de Z, "Corte 27", "Corte 28"…). */
export function nextSectionName(views: SectionView[]): string {
  const used = new Set(views.map((v) => v.name));
  for (let i = 0; i < 26; i++) {
    const name = `Corte ${String.fromCharCode(65 + i)}`;
    if (!used.has(name)) return name;
  }
  for (let n = 27; ; n++) {
    const name = `Corte ${n}`;
    if (!used.has(name)) return name;
  }
}

/**
 * Corte: o primeiro ponto inicia a linha e o segundo fecha o trecho inicial (a vista já é criada, como antes). Novos
 * cliques acrescentam vértices à linha segmentada; os trechos podem dobrar (degraus ortogonais) e o observador fica à
 * esquerda de cada trecho a→b (convenção de SectionView). Cria a vista com `addView`, nome automático e profundidade
 * padrão, e volta à seleção.
 */
export class SectionTool extends ToolBase {
  readonly id = 'section';
  readonly label = 'Corte';
  override get hint(): string {
    return this.t('tl_hint_section');
  }
  private points: Vec2[] = [];
  /** Vista criada no segundo clique: novos cliques acrescentam trechos à linha (corte segmentado). */
  private provisional: { id: string; points: Vec2[] } | null = null;

  protected reset(): void {
    this.points = [];
    this.provisional = null;
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return this.points.length > 0;
  }

  private pathPreview(a: Vec2, b: Vec2, middle: Vec2[]): void {
    const path = [a, ...middle, b];
    const length = sectionPathLengthPoints(path);
    if (length < 1e-6) return;
    this.items.push({ kind: 'sectionLine', a: path[0]!, b: path[path.length - 1]!, ...(middle.length > 0 ? { vertices: middle } : {}), dashed: true });
    this.items.push({ kind: 'label', at: mid(a, b), text: fmt(unitsOf(this.env.project()), length) });
  }

  override move(p: PointerInfo): void {
    const base = this.provisional ? this.provisional.points : this.points;
    const anchor = base[base.length - 1] ?? null;
    const inf = this.snap(p, contextoDeTraco(anchor));
    this.items = [];
    if (base.length === 0) {
      this.items.push({ kind: 'point', at: inf.point });
      this.env.say(this.hint);
      return;
    }
    const a = base[0]!;
    const b = inf.point;
    if (dist(a, b) < 1e-6) return;
    this.pathPreview(a, b, base.slice(1));
    this.env.say(this.t('tl_msg_section_next'));
  }

  override click(p: PointerInfo): void {
    if (this.provisional) {
      const current = this.provisional;
      const last = current.points[current.points.length - 1]!;
      const inf = this.snap(p, contextoDeTraco(last));
      if (dist(last, inf.point) < 0.05) return;
      const points = [...current.points, inf.point];
      const a = points[0]!, b = points[points.length - 1]!;
      const vertices = points.slice(1, -1);
      const view = this.env.project().views.find((v) => v.id === current.id);
      if (!view) return;
      const refA = view.refs?.a ?? endRefAt(this.env.project(), this.env.levelId(), a);
      const refB = endRefAt(this.env.project(), this.env.levelId(), b);
      const refs = refA || refB
        ? { ...(refA ? { a: refA } : {}), ...(refB ? { b: { wallId: refB.wallId, end: refB.end } } : {}) }
        : undefined;
      this.env.exec({ type: 'updateView', id: view.id, patch: { a, b, vertices: vertices.length > 0 ? vertices : undefined, refs } });
      current.points = points;
      this.env.say(this.t('tl_msg_section_created', { view: view.name }));
      return;
    }
    const previous = this.points[this.points.length - 1] ?? null;
    const inf = this.snap(p, contextoDeTraco(previous));
    if (this.points.length === 0) {
      this.points = [inf.point];
      this.env.say(this.t('tl_msg_section_next'));
      return;
    }
    const a = this.points[0]!;
    const b = inf.point;
    if (dist(a, b) < 0.05) return;
    const middle = this.points.slice(1);
    const refA = endRefAt(this.env.project(), this.env.levelId(), a);
    const refB = endRefAt(this.env.project(), this.env.levelId(), b);
    const view: SectionView = {
      id: makeId('v'),
      name: nextSectionName(this.env.project().views),
      kind: 'section',
      a,
      b,
      ...(middle.length > 0 ? { vertices: middle } : {}),
      depth: DEFAULT_SECTION_DEPTH,
      ...(refA || refB
        ? { refs: { ...(refA ? { a: { wallId: refA.wallId, end: refA.end } } : {}), ...(refB ? { b: { wallId: refB.wallId, end: refB.end } } : {}) } }
        : {}),
    };
    this.env.exec({ type: 'addView', view });
    this.provisional = { id: view.id, points: [...this.points, b] };
    this.points = [];
    // Primeiro volta à seleção (que, na vista de corte, levaria à planta) e só então abre a vista criada.
    this.env.done();
    this.env.openView?.(view.id);
    this.env.say(this.t('tl_msg_section_created', { view: view.name }));
  }
}
