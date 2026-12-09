import type { Vec2 } from '@hestia/geom';
import type { Id } from '@hestia/model';
import { aplicarPlanoTrecho, itensDoPlanoTrecho, textoDoPlanoTrecho, type PlanoTrecho } from './tuboPegadoresPlano.ts';
import { trechoEm } from './tuboTrecho.ts';
import { planejarUniaoAlternativas } from './tuboUnir.ts';
import type { PointerInfo, PreviewItem, ToolEnv } from './types.ts';

/** Unir sobre tubo e eletroduto (F6a/M14): dois cliques; com múltiplos caminhos possíveis, Tab alterna até 4 alternativas. */
export class UneTubo {
  private primeiro: { id: Id; at: Vec2 } | null = null;
  private alts: PlanoTrecho[] = [];
  private indice = 0;
  private alvoChave = '';

  constructor(private readonly env: ToolEnv) {}

  busy(): boolean {
    return this.primeiro !== null;
  }

  reset(): void {
    this.primeiro = null;
    this.alts = [];
    this.indice = 0;
    this.alvoChave = '';
  }

  private tubo(at: Vec2): Id | null {
    return trechoEm(this.env.project(), this.env.levelId(), at, Math.max(0.02, 6 * this.env.metersPerPixel()))?.id ?? null;
  }

  trata(at: Vec2): boolean {
    return this.primeiro !== null || this.tubo(at) !== null;
  }

  private atualizarPlanos(at: Vec2): PlanoTrecho | null {
    const alvo = this.tubo(at);
    if (!this.primeiro || !alvo || alvo === this.primeiro.id) {
      this.alts = [];
      this.indice = 0;
      this.alvoChave = '';
      return null;
    }
    const ch = `${this.primeiro.id}:${alvo}`;
    if (ch !== this.alvoChave || this.alts.length === 0) {
      this.alvoChave = ch;
      this.indice = 0;
      this.alts = planejarUniaoAlternativas(this.env.project(), this.primeiro, { id: alvo, at });
    }
    return this.alts[this.indice] ?? null;
  }

  move(p: PointerInfo): PreviewItem[] | null {
    if (!this.trata(p.raw)) return null;
    const pr = this.env.project();
    const sob = this.tubo(p.raw);
    const plano = this.atualizarPlanos(p.raw);
    if (plano?.bloqueado !== undefined) this.env.say(`Bloqueado: ${plano.bloqueado}${plano.sugestao ? ' ' + plano.sugestao : ''}`);
    else if (this.alts.length > 1) this.env.say(`Unir: Opção ${this.indice + 1} de ${this.alts.length}. Tab alterna; clique ou Enter confirma.`);
    return [{ kind: 'highlight', ids: [...(this.primeiro ? [this.primeiro.id] : []), ...(sob ? [sob] : [])] }, ...itensDoPlanoTrecho(pr, plano)];
  }

  tab(reverso = false): boolean {
    if (!this.primeiro || this.alts.length <= 1) return false;
    const n = this.alts.length;
    this.indice = reverso ? (this.indice - 1 + n) % n : (this.indice + 1) % n;
    const cur = this.alts[this.indice];
    if (cur?.bloqueado !== undefined) this.env.say(`Bloqueado: ${cur.bloqueado}`);
    else this.env.say(`Unir: Opção ${this.indice + 1} de ${n}. Tab alterna; clique ou Enter confirma.`);
    return true;
  }

  confirm(): boolean {
    const plano = this.alts[this.indice];
    if (!this.primeiro || !plano) return false;
    return this.aplicar(plano);
  }

  click(p: PointerInfo): void {
    const alvo = this.tubo(p.raw);
    if (!this.primeiro) {
      if (!alvo) return;
      this.primeiro = { id: alvo, at: p.raw };
      this.alts = [];
      this.indice = 0;
      this.alvoChave = '';
      this.env.say('Unir: clique no outro trecho, perto da ponta que deve ser unida.');
      return;
    }
    const plano = this.atualizarPlanos(p.raw);
    if (!plano) {
      this.env.say('Escolha outro trecho.');
      return;
    }
    this.aplicar(plano);
  }

  private aplicar(plano: PlanoTrecho): boolean {
    const r = aplicarPlanoTrecho(this.env, plano, 'Unir tubos');
    if (!r.ok) {
      this.env.say(`Bloqueado: ${r.motivo}`);
      return false;
    }
    this.reset();
    const texto = textoDoPlanoTrecho(plano);
    const notaQueda = plano.nota && /queda/i.test(plano.nota) ? ` ${plano.nota}` : '';
    this.env.say(`Trechos unidos. ${[...r.avisos].join(' ')}${notaQueda}`.trim());
    if (texto !== '' && this.env.alert) this.env.alert(texto);
    return true;
  }
}
