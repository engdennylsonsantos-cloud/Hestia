import { dist, type Vec2 } from '@hestia/geom';
import {
  DEFAULT_TIPO_BRISE_ID,
  brisePecasMundo,
  isBrise,
  levelElevation,
  makeBrise,
  tipoBriseOf,
  tiposBriseOf,
  type Brise,
  type Id,
  type Project,
} from '@hestia/model';
import { ToolBase, makeId } from './base.ts';
import { contextoDeTraco, lerComprimentoDigitado, pontoPorComprimento, RascunhoPolilinha } from './desenhoPolilinha.ts';
import { segmentLengthDim } from './dims/providers/wall.ts';
import type { DimRef, TempDim } from './dims/types.ts';
import type { PointerInfo, PreviewItem, SegmentoPrevia3D } from './types.ts';

/** Tipo de brise válido: o pedido se existir no projeto, senão o padrão, senão o primeiro. */
export function tipoBriseValido(p: Project, want?: Id | null): Id | null {
  const map = p.tiposBrise;
  if (want && map?.[want]) return want;
  if (map?.[DEFAULT_TIPO_BRISE_ID]) return DEFAULT_TIPO_BRISE_ID;
  const ids = map ? Object.keys(map) : Object.values(tiposBriseOf(p)).map((x) => x.id);
  return ids[0] ?? null;
}

/**
 * Ferramenta de brise/painel de ripas: traçado por linha em dois cliques (planta ou 3D), pelo núcleo comum
 * (`desenhoPolilinha`) para snaps, Orto/Polar, rastreios e comprimento digitado. O painel sobe a partir do nível ativo
 * (base deslocada por `cotaBase`), com as ripas e a estrutura do tipo escolhido.
 */
export class BriseTool extends ToolBase {
  readonly id = 'brise';
  readonly label = 'Brise';
  readonly pick3d = true;
  readonly hover3d = true;
  override get hint(): string {
    return this.t('tl_hint_brise');
  }

  private rascunho = new RascunhoPolilinha();
  private last: Vec2 | null = null;

  protected reset(): void {
    this.rascunho.limpar();
    this.last = null;
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return this.rascunho.ativo;
  }

  /** No 3D, projeta o raio no plano horizontal do nível ativo (cota da base). */
  private ponto3d(p: PointerInfo): Vec2 | null {
    const ray = p.ray3d;
    if (!ray) return null;
    const z = levelElevation(this.env.project(), this.env.levelId());
    const [ox, oy, oz] = ray.origem;
    const [dx, dy, dz] = ray.direcao;
    if (Math.abs(dz) < 1e-9) return null;
    const k = (z - oz) / dz;
    if (!(k >= 0)) return null;
    return { x: ox + dx * k, y: oy + dy * k };
  }

  private snapPoint(p: PointerInfo): Vec2 {
    const p3 = this.ponto3d(p);
    if (p3) return p3;
    return this.snap(p, contextoDeTraco(this.rascunho.ultimo)).point;
  }

  private previewPanel(p: Project, cursor: Vec2 | null): void {
    const pts = this.rascunho.pts;
    const items: PreviewItem[] = [];
    if (pts.length > 0) {
      const a = pts[0]!;
      const b = cursor ?? this.last ?? a;
      if (dist(a, b) > 1e-6) {
        const typeId = tipoBriseValido(p, this.env.options().briseTypeId) ?? DEFAULT_TIPO_BRISE_ID;
        const previa: Brise = { ...makeBrise({ id: 'preview', levelId: this.env.levelId(), typeId, a, b }), order: 0 };
        for (const peca of brisePecasMundo(p, previa)) items.push({ kind: 'polygon', ring: peca.poligono, dashed: true });
        if (cursor) items.push({ kind: 'line', a, b: cursor, dashed: true });
      }
    }
    this.items = items;
  }

  /** Prévia 3D do painel em traçado: arestas das ripas e montantes entre a base e o topo. */
  preview3d(): SegmentoPrevia3D[] {
    const p = this.env.project();
    const a = this.rascunho.ultimo;
    const b = this.last;
    if (!a || !b || dist(a, b) < 1e-6) return [];
    const typeId = tipoBriseValido(p, this.env.options().briseTypeId) ?? DEFAULT_TIPO_BRISE_ID;
    const previa: Brise = { ...makeBrise({ id: 'preview', levelId: this.env.levelId(), typeId, a, b }), order: 0 };
    const out: SegmentoPrevia3D[] = [];
    for (const peca of brisePecasMundo(p, previa)) {
      const ring = peca.poligono;
      for (let i = 0; i < ring.length; i++) {
        const q0 = ring[i]!;
        const q1 = ring[(i + 1) % ring.length]!;
        out.push({ a: [q0.x, q0.y, peca.z0], b: [q1.x, q1.y, peca.z0], dashed: true });
        out.push({ a: [q0.x, q0.y, peca.z1], b: [q1.x, q1.y, peca.z1], dashed: true });
        out.push({ a: [q0.x, q0.y, peca.z0], b: [q0.x, q0.y, peca.z1], dashed: true });
      }
    }
    return out;
  }

  override move(p: PointerInfo): void {
    const q = this.snapPoint(p);
    this.last = q;
    this.previewPanel(this.env.project(), this.rascunho.ultimo ? q : null);
  }

  private commitAt(q: Vec2): void {
    const pts = this.rascunho.pts;
    if (pts.length === 0) {
      this.rascunho.adicionar(q);
      this.env.say(this.t('tl_msg_brise_first'));
      this.previewPanel(this.env.project(), null);
      return;
    }
    const a = pts[0]!;
    if (dist(a, q) < 1e-6) return;
    const project = this.env.project();
    const typeId = tipoBriseValido(project, this.env.options().briseTypeId);
    if (!typeId) {
      this.env.say(this.t('tl_msg_brise_no_type'));
      return;
    }
    const brise = makeBrise({ id: makeId('br'), levelId: this.env.levelId(), typeId, a, b: q });
    this.env.transaction(this.t('tl_undo_create_brise'), () => {
      this.env.exec({ type: 'addBrise', brise });
    });
    this.env.setSelection([brise.id]);
    this.reset();
    this.env.say(this.t('tl_msg_brise_created'));
  }

  override click(p: PointerInfo): void {
    this.commitAt(this.snapPoint(p));
  }

  override type(text: string): boolean {
    const a = this.rascunho.ultimo;
    if (!a) return false;
    const v = lerComprimentoDigitado(this.env, text);
    if (v === null) return true;
    const q = pontoPorComprimento(a, this.inf?.point ?? this.last ?? a, v);
    this.commitAt(q);
    return true;
  }

  override inputPrompt(): string | null {
    return this.rascunho.ativo ? this.t('tl_inp_length') : null;
  }

  tempDims(_overrides: Readonly<Record<string, DimRef>> = {}): TempDim[] {
    const a = this.rascunho.ultimo;
    return a && this.last ? [segmentLengthDim(a, this.last)] : [];
  }
}

/** Cria um brise por dados (testes e ações), num único comando `addBrise`. */
export function criarBrise(env: Pick<import('./types.ts').ToolEnv, 'project' | 'exec' | 'setSelection'>, levelId: Id, a: Vec2, b: Vec2, opts: { typeId?: Id | null; mark?: string; altura?: number | null; afastamento?: number | null; cotaBase?: number } = {}): { id: Id } | { error: string } {
  const p = env.project();
  const typeId = tipoBriseValido(p, opts.typeId ?? null);
  if (!typeId) return { error: 'O projeto não tem tipo de brise.' };
  const type = tipoBriseOf(p, typeId);
  const id = makeId('br');
  const brise: Omit<Brise, 'order'> = makeBrise({
    id,
    levelId,
    typeId,
    a,
    b,
    cotaBase: opts.cotaBase ?? 0,
    altura: opts.altura === undefined ? type.altura : opts.altura,
    afastamento: opts.afastamento === undefined ? type.afastamento : opts.afastamento,
    mark: opts.mark ?? '',
  });
  env.exec({ type: 'addBrise', brise });
  env.setSelection([id]);
  return { id };
}

export function brisesOnLevel(p: Pick<Project, 'elements'>, levelId: Id): Brise[] {
  return Object.values(p.elements).filter((e): e is Brise => isBrise(e) && e.levelId === levelId);
}

export { RascunhoPolilinha };
