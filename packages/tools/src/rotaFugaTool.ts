import { dist, type Vec2 } from '@hestia/geom';
import { comprimentoDaPolilinhaMm, portaNoPonto } from '@hestia/engine';
import { formatQuantity, unitsOf, type Id } from '@hestia/model';
import { ToolBase, makeId } from './base.ts';
import { RascunhoPolilinha, contextoDeTraco } from './desenhoPolilinha.ts';
import type { PointerInfo } from './types.ts';

/**
 * Ferramenta Rota de fuga (ficha M98): cliques sucessivos formam a polilinha, do ponto mais distante até a porta de saída. O clique
 * numa porta põe o ponto no centro dela e a marca como saída (`saidaId`); Enter conclui (grava com `addRotaFuga`, um passo de
 * desfazer) e Esc cancela. O traçado passa pelo núcleo comum (`desenhoPolilinha`), com os mesmos snaps, Orto e Polar da parede.
 * A medida e a conferência são do motor (`rotaFuga.ts`); a ferramenta só desenha e grava. Pontos gravados em mm.
 */
export class RotaFugaTool extends ToolBase {
  readonly id = 'rotaFuga';
  readonly label = 'Rota de fuga';
  override get hint(): string {
    return this.t('tl_hint_rota_fuga');
  }
  private rascunho = new RascunhoPolilinha();
  private saidaId: Id | undefined;

  protected reset(): void {
    this.rascunho.limpar();
    this.saidaId = undefined;
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return this.rascunho.ativo;
  }

  override move(p: PointerInfo): void {
    const inf = this.snap(p, contextoDeTraco(this.rascunho.ultimo));
    this.desenhar(this.saidaId === undefined ? inf.point : null);
  }

  override click(p: PointerInfo): void {
    if (this.saidaId !== undefined) {
      this.env.say(this.t('tl_msg_rota_fuga_porta'));
      return;
    }
    const inf = this.snap(p, contextoDeTraco(this.rascunho.ultimo));
    const porta = this.rascunho.ativo ? portaNoPonto(this.env.project(), this.env.levelId(), inf.point) : null;
    if (porta) {
      this.rascunho.adicionar(porta.centro);
      this.saidaId = porta.id;
      this.env.say(this.t('tl_msg_rota_fuga_porta'));
    } else {
      this.rascunho.adicionar(inf.point);
    }
    this.desenhar(null);
  }

  /** Enter: grava a rota quando há pelo menos dois pontos; com menos, só avisa e segue. */
  override confirm(): void {
    if (this.rascunho.pts.length < 2) {
      this.env.say(this.hint);
      return;
    }
    const p = this.env.project();
    const nivelId = this.env.levelId();
    const pontos = this.rascunho.pts.map((q): [number, number] => [Math.round(q.x * 1e6) / 1e3, Math.round(q.y * 1e6) / 1e3]);
    const numero = Object.values(p.rotasFuga ?? {}).filter((r) => r.nivelId === nivelId).length + 1;
    const saidaId = this.saidaId;
    try {
      this.env.transaction('Criar rota de fuga', () => {
        this.env.exec({ type: 'addRotaFuga', rota: { id: makeId('rf'), nivelId, nome: `Rota ${numero}`, pontos, ...(saidaId !== undefined ? { saidaId } : {}) } });
      });
    } catch (e) {
      this.env.say(e instanceof Error ? e.message : String(e));
      return;
    }
    this.reset();
    this.env.say(this.hint);
  }

  /** Prévia: pontos e trechos confirmados, trecho elástico até o cursor e o comprimento total no último ponto. */
  private desenhar(cursor: Vec2 | null): void {
    const pts = this.rascunho.pts;
    const todos = cursor && pts.length > 0 ? [...pts, cursor] : pts;
    this.items = [
      ...pts.map((at) => ({ kind: 'point' as const, at })),
      ...todos.slice(1).map((b, i) => ({ kind: 'line' as const, a: todos[i]!, b, dashed: true, tone: 'covered' as const })),
    ];
    if (todos.length >= 2) {
      const fim = todos[todos.length - 1]!;
      const ultimo = todos[todos.length - 2]!;
      const mm = comprimentoDaPolilinhaMm(todos);
      this.items.push({ kind: 'label', at: { x: (fim.x + ultimo.x) / 2, y: (fim.y + ultimo.y) / 2 }, text: formatQuantity(unitsOf(this.env.project()), 'length', mm / 1000) });
      if (dist(fim, ultimo) < 1e-9) this.items.pop();
    }
  }
}
