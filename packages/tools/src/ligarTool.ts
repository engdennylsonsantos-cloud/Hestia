import type { Vec2 } from '@hestia/geom';
import { isComponent, type Id, type Project } from '@hestia/model';
import { ToolBase } from './base.ts';
import { planejarLigacao, type AlternativaLigacao, type DestinoLigacao } from './ligarRota.ts';
import { alvoLigar3d, marcadoresPortas3d } from './planoTresD.ts';
import { mundoParaVista, type QuadroVista } from './planoVista.ts';
import { pickRoomAt } from './roomPick.ts';
import { ligacoesAbertas, semOrigem, type LigacaoAberta } from './tuboApoio.ts';
import { itensPlanoNaVista, itensPortasNaVista, meioDeTuboNaVista, portaNaVistaEm, quadroAtivo } from './tuboCorteHelper.ts';
import { extremosDoTubo } from './tuboGeometria.ts';
import { meioDeTubo, type MeioDeTubo } from './tuboMeio.ts';
import { DOMINIOS_DE_TUBO } from './tuboOrigem.ts';
import { aplicarPlanoTrecho, itensDoPlanoTrecho } from './tuboPegadoresPlano.ts';
import { dnDaPortaTexto, itensDePortas } from './tuboPortas.ts';
import type { PointerInfo, PreviewItem, SegmentoPrevia3D } from './types.ts';

/**
 * Ferramenta Ligar (ficha M12): 2 cliques com rota automática e prévia fantasma.
 * 1º clique escolhe a ponta/porta de origem; 2º clique trava o destino (ponta, meio de tubo,
 * aparelho/quadro ou ambiente); Tab alterna até 4 alternativas; Enter ou clique confirma; Esc volta.
 */

const TOLERANCIA_PORTA_M = 0.15;
const PX_PORTA = 14;
const RAIO_HALO = 8;

function portaSobCursor(p: Project, at: Vec2, levelId: Id, tol: number, excluirCompId?: Id): LigacaoAberta | null {
  let melhor: LigacaoAberta | null = null;
  let dMin = Infinity;
  for (const l of ligacoesAbertas(p)) {
    if (excluirCompId && l.componentId === excluirCompId) continue;
    const c = p.elements[l.componentId];
    if (!isComponent(c) || c.levelId !== levelId) continue;
    if (!DOMINIOS_DE_TUBO.has(l.lig.dominio)) continue;
    const d = Math.hypot(l.lig.posicaoMundo[0] - at.x, l.lig.posicaoMundo[1] - at.y);
    if (d <= tol && d < dMin) {
      dMin = d;
      melhor = l;
    }
  }
  return melhor;
}

function meioDeTuboSobCursor(p: Project, at: Vec2, levelId: Id, tol: number, excluirCompId?: Id): MeioDeTubo | null {
  const fams = new Set<string>();
  for (const e of Object.values(p.elements)) {
    const cat = isComponent(e) ? p.componentFamilies?.[e.familyId]?.categoria : undefined;
    if (isComponent(e) && e.levelId === levelId && e.id !== excluirCompId && (cat === 'tubulacao' || cat === 'eletroduto') && extremosDoTubo(p, e)) fams.add(e.familyId);
  }
  let melhor: MeioDeTubo | null = null;
  let dMin = Infinity;
  for (const famId of fams) {
    const m = meioDeTubo(p, famId, at, 0, tol, tol, Infinity, excluirCompId);
    if (!m) continue;
    const d = Math.hypot(m.xyz[0] - at.x, m.xyz[1] - at.y);
    if (d < dMin) {
      dMin = d;
      melhor = m;
    }
  }
  return melhor;
}

function halo(at: Vec2, r: number): PreviewItem {
  const pts: Vec2[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (2 * Math.PI * i) / 16;
    pts.push({ x: at.x + r * Math.cos(a), y: at.y + r * Math.sin(a) });
  }
  return { kind: 'polygon', ring: pts };
}

function chaveDestino(d: DestinoLigacao | null): string {
  if (!d) return '';
  if (d.tipo === 'porta') return `p:${d.alvo.componentId}:${d.alvo.lig.id}`;
  if (d.tipo === 'meio') return `m:${d.meio.c.id}:${Math.round(d.meio.xyz[0] * 100)}:${Math.round(d.meio.xyz[1] * 100)}`;
  return `a:${d.levelId}:${Math.round(d.at.x * 10)}:${Math.round(d.at.y * 10)}`;
}

export class LigarTool extends ToolBase {
  readonly id = 'ligar';
  readonly label = 'Ligar';
  readonly hint = 'Ligar: clique na ponta aberta ou porta de origem. Esc sai.';
  readonly pick3d = true;
  readonly hover3d = true;

  private origem: LigacaoAberta | null = null;
  private alternativas: AlternativaLigacao[] = [];
  private indice = 0;
  private chaveAlvo = '';
  private travado = false;
  private raw: Vec2 = { x: 0, y: 0 };
  private hoverPorta: LigacaoAberta | null = null;
  private lastPtr3d: { cursor: readonly [number, number, number] } | null = null;

  protected reset(): void {
    this.origem = null;
    this.alternativas = [];
    this.indice = 0;
    this.chaveAlvo = '';
    this.travado = false;
    this.hoverPorta = null;
    this.lastPtr3d = null;
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return this.origem !== null;
  }

  private tolerancia(): number {
    return Math.max(TOLERANCIA_PORTA_M, PX_PORTA * this.env.metersPerPixel());
  }

  private atual(): AlternativaLigacao | null {
    return this.alternativas[this.indice] ?? null;
  }

  private falarStatus(): void {
    const alt = this.atual();
    if (!alt) return;
    if (alt.bloqueado !== undefined) {
      this.env.say(`Bloqueado: ${alt.bloqueado}${alt.sugestao ? ' ' + alt.sugestao : ''}`);
      return;
    }
    const n = this.alternativas.length;
    const peca = alt.rotuloPeca === 'Tê 90°' || alt.rotuloPeca === 'Junção 45°' ? `Ramal — ${alt.rotuloPeca}` : alt.rotuloPeca;
    const sufixo = this.travado ? 'Tab alterna; Enter ou clique para confirmar; Esc volta.' : 'Clique para escolher destino.';
    this.env.say(`Ligar: Opção ${this.indice + 1} de ${n} (${peca}). ${sufixo}`);
  }

  private quadroVista(): QuadroVista | null {
    return quadroAtivo(this.env);
  }

  private montarPrevia(): void {
    const p = this.env.project();
    const mpp = this.env.metersPerPixel();
    const q = this.quadroVista();
    const itens: PreviewItem[] = [];
    if (this.origem) {
      const c = q ? (() => { const mv = mundoParaVista(q, this.origem!.lig.posicaoMundo); return { x: mv.t, y: mv.z }; })() : { x: this.origem.lig.posicaoMundo[0], y: this.origem.lig.posicaoMundo[1] };
      const abertasCompativeis = semOrigem(ligacoesAbertas(p), this.origem.lig.posicaoMundo).filter(
        (ab) => ab.componentId !== this.origem!.componentId && ab.lig.dominio === this.origem!.lig.dominio,
      );
      if (q) {
        itens.push(
          ...itensPortasNaVista(p, q, this.raw, null, this.hoverPorta, mpp, true, this.origem.lig.posicaoMundo, this.env.section?.()?.hidden?.(), this.origem.componentId)
            .filter((item) => {
              if (item.kind !== 'polygon') return true;
              const cx = item.ring.reduce((s, pt) => s + pt.x, 0) / Math.max(item.ring.length, 1);
              const cy = item.ring.reduce((s, pt) => s + pt.y, 0) / Math.max(item.ring.length, 1);
              return abertasCompativeis.some((ab) => {
                const mv = mundoParaVista(q, ab.lig.posicaoMundo);
                return Math.hypot(mv.t - cx, mv.z - cy) < 0.02;
              });
            }),
        );
      } else {
        itens.push(...itensDePortas(this.raw, null, abertasCompativeis, this.hoverPorta, mpp, true));
      }
      itens.push(halo(c, RAIO_HALO * mpp));
      itens.push({ kind: 'highlight', ids: [this.origem.componentId] });
    }
    const alt = this.atual();
    if (alt) itens.push(...(q ? itensPlanoNaVista(p, q, alt) : itensDoPlanoTrecho(p, alt)));
    this.items = itens;
  }

  private buscarPorta(p: Project, at: Vec2, excluirCompId?: Id, ptr?: PointerInfo): LigacaoAberta | null {
    const q = this.quadroVista();
    if (q) {
      return portaNaVistaEm(p, q, at, this.tolerancia(), null, true, { excluirCompId, hidden: this.env.section?.()?.hidden?.() });
    }
    if (ptr && (ptr.ray3d || ptr.hitZ !== undefined)) {
      return alvoLigar3d(this.env, ptr, this.tolerancia(), excluirCompId, this.origem?.lig.dominio).porta;
    }
    return portaSobCursor(p, at, this.env.levelId(), this.tolerancia(), excluirCompId);
  }

  private resolverDestino(p: Project, ptr: PointerInfo, permitirAmbiente: boolean): DestinoLigacao | null {
    if (!this.origem) return null;
    const at = ptr.raw;
    const tol = this.tolerancia();
    const levelId = this.env.levelId();
    const q = this.quadroVista();
    if (!q && (ptr.ray3d || ptr.hitZ !== undefined)) {
      const a3d = alvoLigar3d(this.env, ptr, tol, this.origem.componentId, this.origem.lig.dominio);
      if (a3d.porta) return { tipo: 'porta', alvo: a3d.porta };
      if (a3d.meio) return { tipo: 'meio', meio: a3d.meio };
      return null;
    }
    const porta = this.buscarPorta(p, at, this.origem.componentId);
    if (porta) return { tipo: 'porta', alvo: porta };
    const meio = q
      ? meioDeTuboNaVista(p, q, at, tol, { excluirCompId: this.origem.componentId, hidden: this.env.section?.()?.hidden?.() })
      : meioDeTuboSobCursor(p, at, levelId, tol, this.origem.componentId);
    if (meio) return { tipo: 'meio', meio };
    if (q) return null;
    if (permitirAmbiente || pickRoomAt(p, levelId, at) !== null) {
      return { tipo: 'ambiente', at, levelId };
    }
    return null;
  }

  private atualizarAlternativas(dest: DestinoLigacao | null): void {
    if (!this.origem || !dest) {
      if (!this.travado) {
        this.alternativas = [];
        this.indice = 0;
        this.chaveAlvo = '';
      }
      return;
    }
    const chave = chaveDestino(dest);
    if (chave === this.chaveAlvo && this.alternativas.length > 0) return;
    this.chaveAlvo = chave;
    this.alternativas = planejarLigacao(this.env.project(), this.origem, dest);
    this.indice = 0;
    this.falarStatus();
  }

  blocked(): boolean {
    const alt = this.atual();
    return alt?.bloqueado !== undefined;
  }

  override move(p: PointerInfo): void {
    this.raw = p.raw;
    const proj = this.env.project();
    const mpp = this.env.metersPerPixel();
    if (p.ray3d || p.hitZ !== undefined) {
      const zCursor = p.hitZ ?? this.origem?.lig.posicaoMundo[2] ?? 0;
      this.lastPtr3d = { cursor: [p.raw.x, p.raw.y, zCursor] };
    } else {
      this.lastPtr3d = null;
    }
    if (!this.origem) {
      const sob = this.buscarPorta(proj, p.raw, undefined, p);
      this.hoverPorta = sob;
      const q = this.quadroVista();
      const hidden = this.env.section?.()?.hidden?.();
      this.items = q
        ? itensPortasNaVista(proj, q, p.raw, null, sob, mpp, true, undefined, hidden)
        : itensDePortas(p.raw, null, ligacoesAbertas(proj), sob, mpp, true);
      if (sob) {
        const pos = q ? (() => { const mv = mundoParaVista(q, sob.lig.posicaoMundo); return { x: mv.t, y: mv.z }; })() : { x: sob.lig.posicaoMundo[0], y: sob.lig.posicaoMundo[1] };
        const hasLabel = this.items.some((it) => it.kind === 'label');
        if (!hasLabel) this.items.push({ kind: 'label', at: pos, text: `Porta: ${sob.lig.nome}${dnDaPortaTexto(sob.lig)}` });
      }
      return;
    }
    this.hoverPorta = this.buscarPorta(proj, p.raw, this.origem.componentId, p);
    if (!this.travado) {
      const dest = this.resolverDestino(proj, p, false);
      this.atualizarAlternativas(dest);
    }
    this.montarPrevia();
  }

  preview3d(): SegmentoPrevia3D[] {
    const out: SegmentoPrevia3D[] = [];
    if (this.lastPtr3d) {
      out.push(
        ...marcadoresPortas3d(
          this.env,
          this.lastPtr3d.cursor,
          null,
          this.hoverPorta,
          true,
          {
            excluirOrigem: this.origem?.lig.posicaoMundo,
            excluirCompId: this.origem?.componentId,
            dominio: this.origem?.lig.dominio,
          },
        ),
      );
    }
    if (this.origem) {
      const o = this.origem.lig.posicaoMundo;
      out.push({ a: o, b: o, point: o });
    }
    const alt = this.atual();
    if (!alt) return out;
    if (alt.bloqueado !== undefined && alt.trechoBloqueado) {
      out.push({ a: alt.trechoBloqueado.a, b: alt.trechoBloqueado.b, dashed: true, invalid: true });
      return out;
    }
    for (const s of [...alt.esticados, ...alt.fantasmas]) out.push({ a: s.a, b: s.b, dashed: true });
    return out;
  }

  override click(p: PointerInfo): void {
    this.raw = p.raw;
    const proj = this.env.project();
    if (!this.origem) {
      const orig = this.buscarPorta(proj, p.raw, undefined, p);
      if (!orig) {
        this.env.say('Ligar: clique numa ponta aberta de tubo ou porta livre compatível.');
        return;
      }
      this.origem = orig;
      this.travado = false;
      this.alternativas = [];
      this.indice = 0;
      this.chaveAlvo = '';
      this.montarPrevia();
      this.env.say('Ligar: clique na porta de destino, no meio de um tubo ou no ambiente. Esc volta.');
      return;
    }
    if (this.travado) {
      this.aplicarAtual();
      return;
    }
    const dest = this.resolverDestino(proj, p, true);
    if (!dest) {
      this.env.say('Ligar: clique numa porta compatível, no meio de um tubo ou em um ambiente com pontos.');
      return;
    }
    this.chaveAlvo = '';
    this.atualizarAlternativas(dest);
    this.travado = true;
    this.montarPrevia();
    this.falarStatus();
  }

  override tab(reverso = false): void {
    if (!this.origem || this.alternativas.length <= 1) return;
    const n = this.alternativas.length;
    this.indice = reverso ? (this.indice - 1 + n) % n : (this.indice + 1) % n;
    this.montarPrevia();
    this.falarStatus();
  }

  override confirm(): void {
    if (!this.origem) return;
    this.aplicarAtual();
  }

  private aplicarAtual(): void {
    const alt = this.atual();
    if (!alt) return;
    if (alt.bloqueado !== undefined) {
      this.falarStatus();
      return;
    }
    const res = aplicarPlanoTrecho(this.env, alt, 'Ligar pontos');
    if (!res.ok) {
      this.env.say(`Bloqueado: ${res.motivo}`);
      return;
    }
    const avisos = res.avisos.length > 0 ? ` ${res.avisos.join(' ')}` : '';
    this.reset();
    this.env.say(`Ligação criada.${avisos}`);
  }
}
