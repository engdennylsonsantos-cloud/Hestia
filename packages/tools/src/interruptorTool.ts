import {
  classeDoPonto, comandoDaLuminaria, comandoDoInterruptor, interruptoresDoComando, ligacoesDeComando, planejarInterruptorExtra,
  planejarLigarLuminarias, planejarSoltarLuminaria, type ResultadoComando,
} from '@hestia/engine';
import { isComponent, type Component, type Id, type Project } from '@hestia/model';
import type { Vec2 } from '@hestia/geom';
import { ToolBase } from './base.ts';
import type { PointerInfo, PreviewItem } from './types.ts';

/*
 * Ferramenta Interruptor (ficha M56): liga interruptor e luminária.
 *
 * 1. Clique num interruptor (ele fica escolhido).
 * 2. Clique nas luminárias que ele acende: cada clique grava na hora (um passo de desfazer por clique).
 * 3. Clique em OUTRO interruptor que ainda não comanda nada: ele vira ponto de comando extra (paralelo com dois,
 *    intermediário com três ou mais).
 * Alt + clique numa luminária solta ela do comando. Esc: primeiro desfaz a escolha, depois sai da ferramenta.
 *
 * A ferramenta nunca sugere ligações: só grava o que o usuário clicou. A prévia mostra os comandos do pavimento.
 */

/** Distância máxima (m) entre o clique e o centro da peça, no mínimo; cresce com o zoom. */
const TOLERANCIA_MIN = 0.25;

type Classe = 'interruptor' | 'luminaria';

/** Peça elétrica da classe sob o ponto (a mais perto do centro), ou a peça apontada no 3D. */
export function pecaEletricaEm(p: Project, levelId: Id, at: Vec2, mpp: number, hit3d?: Id | null): { id: Id; classe: Classe } | null {
  const classeDe = (c: Component): Classe | null => {
    const k = classeDoPonto(p, c);
    return k === 'interruptor' || k === 'luminaria' ? k : null;
  };
  if (hit3d) {
    const c = p.elements[hit3d];
    const k = c && isComponent(c) ? classeDe(c) : null;
    return k ? { id: hit3d, classe: k } : null;
  }
  const tol = Math.max(TOLERANCIA_MIN, 8 * mpp);
  let melhor: { id: Id; classe: Classe; d: number } | null = null;
  for (const e of Object.values(p.elements)) {
    if (!isComponent(e) || e.levelId !== levelId) continue;
    const classe = classeDe(e);
    if (!classe) continue;
    let d = Math.hypot(e.x - at.x, e.y - at.y);
    const limite = tol;
    if (classe === 'luminaria') {
      // A luminária desenha a partir do canto (origem no canto): o clique vale em qualquer ponto do desenho, não só na origem.
      d = Math.min(d, distanciaAoCorpoDaLuminaria(p, e, at));
    }
    if (d <= limite && (!melhor || d < melhor.d)) melhor = { id: e.id, classe, d };
  }
  return melhor ? { id: melhor.id, classe: melhor.classe } : null;
}

/**
 * Distância (m) do ponto ao retângulo desenhado da luminária (0 dentro do corpo). Usa L e P da instância/família e leva o
 * ponto ao sistema local com a rotação e o espelho da peça; o clique no plafon não depende mais de acertar a origem.
 */
export function distanciaAoCorpoDaLuminaria(p: Project, c: Component, at: Vec2): number {
  const fam = p.componentFamilies?.[c.familyId];
  const tipo = fam?.tipos?.find((t) => t.id === fam.tipoPadrao);
  const medida = (id: string): number => {
    const v = c.values?.[id] ?? tipo?.valores?.[id] ?? fam?.parametros?.find((q) => q.id === id)?.padrao;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n / 1000 : 0.6;
  };
  const L = medida('L');
  const P = medida('P');
  const cos = Math.cos(c.rotation);
  const sen = Math.sin(c.rotation);
  const dx = at.x - c.x;
  const dy = at.y - c.y;
  const girado = { x: dx * cos + dy * sen, y: -dx * sen + dy * cos };
  const local = { x: c.mirrored ? -girado.x : girado.x, y: girado.y };
  const q = { x: Math.min(Math.max(local.x, 0), L), y: Math.min(Math.max(local.y, 0), P) };
  return Math.hypot(local.x - q.x, local.y - q.y);
}

export class InterruptorTool extends ToolBase {
  readonly id = 'interruptor';
  readonly label = 'Interruptor';
  readonly hint = 'Interruptor: clique num interruptor e depois nas luminárias que ele acende. Esc sai.';

  private escolhido: Id | null = null;

  protected reset(): void {
    this.escolhido = null;
    this.items = this.linhasDosComandos();
    this.inf = null;
  }

  protected busy(): boolean {
    return this.escolhido !== null;
  }

  private linhasDosComandos(): PreviewItem[] {
    const p = this.env.project();
    const itens: PreviewItem[] = [];
    for (const l of ligacoesDeComando(p, this.env.levelId())) {
      itens.push({ kind: 'line', a: l.de, b: l.para, dashed: true });
    }
    if (this.escolhido) itens.push({ kind: 'highlight', ids: [this.escolhido] });
    return itens;
  }

  override move(pi: PointerInfo): void {
    this.ultimoPonteiro = pi;
    this.raw = pi.raw;
    const itens = this.linhasDosComandos();
    const alvo = pecaEletricaEm(this.env.project(), this.env.levelId(), pi.raw, this.env.metersPerPixel(), pi.hit3d);
    if (alvo) itens.push({ kind: 'highlight', ids: [alvo.id] });
    if (this.escolhido) {
      const de = this.env.project().elements[this.escolhido];
      if (de && isComponent(de)) itens.push({ kind: 'line', a: { x: de.x, y: de.y }, b: pi.raw, dashed: true });
    }
    this.items = itens;
  }

  private gravar(r: ResultadoComando, rotulo: string): boolean {
    if (!r.ok) {
      this.env.say(r.motivo ?? 'Não foi possível ligar.');
      return false;
    }
    this.env.transaction(rotulo, () => {
      for (const c of r.comandos) this.env.exec(c);
    });
    return true;
  }

  override click(pi: PointerInfo): void {
    const p = this.env.project();
    const alvo = pecaEletricaEm(p, this.env.levelId(), pi.raw, this.env.metersPerPixel(), pi.hit3d);
    if (!alvo) {
      this.env.say('Clique num interruptor ou numa luminária.');
      return;
    }
    if (alvo.classe === 'interruptor') {
      this.clicarInterruptor(alvo.id);
    } else if (pi.alt) {
      if (this.gravar(planejarSoltarLuminaria(p, alvo.id), 'Soltar luminária do comando')) this.env.say('Luminária solta do interruptor.');
    } else if (!this.escolhido) {
      const cmd = comandoDaLuminaria(p, alvo.id);
      this.env.say(cmd ? 'Essa luminária já responde a um interruptor. Alt + clique solta.' : 'Escolha primeiro o interruptor.');
    } else if (this.gravar(planejarLigarLuminarias(p, this.escolhido, [alvo.id]), 'Ligar luminária ao interruptor')) {
      this.env.say('Luminária ligada. Clique em outra, ou Esc para trocar de interruptor.');
    }
    this.move(pi);
  }

  private clicarInterruptor(id: Id): void {
    const p = this.env.project();
    if (!this.escolhido) {
      this.escolhido = id;
      const cmd = comandoDoInterruptor(p, id);
      this.env.say(cmd ? `Interruptor escolhido (${interruptoresDoComando(cmd).length} no comando): clique nas luminárias.` : 'Interruptor escolhido: clique nas luminárias que ele acende.');
      return;
    }
    if (id === this.escolhido) return;
    const cmd = comandoDoInterruptor(p, this.escolhido);
    if (!cmd) {
      this.env.say('Ligue antes ao menos uma luminária ao primeiro interruptor.');
      return;
    }
    if (this.gravar(planejarInterruptorExtra(p, cmd.id, id), 'Acrescentar interruptor ao comando')) {
      const novo = this.env.project().comandosEletricos?.[cmd.id];
      this.env.say(novo?.tipo === 'intermediario' ? 'Comando intermediário: três ou mais interruptores.' : 'Comando paralelo: dois interruptores.');
    }
  }
}
