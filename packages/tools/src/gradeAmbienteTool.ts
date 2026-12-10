import { planejarGradeDoAmbiente, ambientesDoNivel, alturaBaseDoBicoMm, FAMILIA_SPRINKLER, notaPreventivo, type PlanoDeGrade } from '@hestia/engine';
import { familiaDaBiblioteca, formatQuantity, unitsOf, type Id } from '@hestia/model';
import { pointInPolygon, type Vec2 } from '@hestia/geom';
import { ToolBase, makeId } from './base.ts';
import { lerComprimentoDigitado } from './desenhoPolilinha.ts';
import { ligarTodasAsPortas } from './ligarTodas.ts';
import type { PointerInfo } from './types.ts';

/**
 * Ferramenta Grade no ambiente (ficha M96): um clique num ambiente mostra a grade de chuveiros automáticos em prévia ao vivo; Enter
 * confirma (uma transação, um Ctrl+Z desfaz a grade inteira) e Esc cancela. Digitar um comprimento muda o espaçamento (padrão: nota
 * `incendio.sprinkler.espacamentoMax`). SÓ chuveiros, que são hidráulica: detector é ponto elétrico e o programa nunca o coloca.
 */
export class GradeAmbienteTool extends ToolBase {
  readonly id = 'gradeAmbiente';
  readonly label = 'Grade no ambiente';
  override get hint(): string {
    return this.t('tl_hint_grade_ambiente');
  }
  private ambienteId: Id | null = null;
  private espacamentoMm: number | null = null;
  private plano: PlanoDeGrade | null = null;

  protected reset(): void {
    this.ambienteId = null;
    this.espacamentoMm = null;
    this.plano = null;
    this.items = [];
    this.inf = null;
  }

  protected busy(): boolean {
    return this.ambienteId !== null;
  }

  override move(p: PointerInfo): void {
    this.snap(p);
  }

  override click(p: PointerInfo): void {
    const q: Vec2 = this.snap(p).point;
    const a = ambientesDoNivel(this.env.project(), this.env.levelId()).find((x) => pointInPolygon(q, x.polygon));
    if (!a) {
      this.env.say(this.t('tl_msg_grade_sem_ambiente'));
      return;
    }
    this.ambienteId = a.id;
    this.recalcular();
  }

  /** Espaçamento digitado (unidades do projeto) + Enter: refaz a grade. */
  override type(text: string): boolean {
    if (this.ambienteId === null) return false;
    const v = lerComprimentoDigitado(this.env, text);
    if (v === null) return false;
    this.espacamentoMm = v * 1000;
    this.recalcular();
    return true;
  }

  private recalcular(): void {
    const p = this.env.project();
    const a = ambientesDoNivel(p, this.env.levelId()).find((x) => x.id === this.ambienteId);
    if (!a) { this.reset(); return; }
    const esp = this.espacamentoMm ?? notaPreventivo(p, 'incendio.sprinkler.espacamentoMax');
    this.plano = planejarGradeDoAmbiente(a, esp, notaPreventivo(p, 'incendio.sprinkler.afastamentoParedeMin'), notaPreventivo(p, 'incendio.sprinkler.afastamentoParedeMax'));
    const meia = 0.05;
    this.items = this.plano.posicoes.map(([x, y]) => ({ kind: 'polygon' as const, ring: [{ x: x - meia, y: y - meia }, { x: x + meia, y: y - meia }, { x: x + meia, y: y + meia }, { x: x - meia, y: y + meia }], dashed: true }));
    const [x0, y0] = this.plano.posicoes[0] ?? [0, 0];
    this.items.push({ kind: 'label', at: { x: x0, y: y0 }, text: this.t('tl_msg_grade_contagem', { n: this.plano.posicoes.length, esp: formatQuantity(unitsOf(p), 'length', this.plano.espacamentoMm / 1000) }) });
    this.env.say(this.t('tl_msg_grade_contagem', { n: this.plano.posicoes.length, esp: formatQuantity(unitsOf(p), 'length', this.plano.espacamentoMm / 1000) }));
  }

  /** Enter: grava os chuveiros numa transação; sem ambiente escolhido, só lembra o que fazer. */
  override confirm(): void {
    if (this.ambienteId === null || !this.plano || this.plano.posicoes.length === 0) {
      this.env.say(this.hint);
      return;
    }
    const p = this.env.project();
    const nivelId = this.env.levelId();
    const a = ambientesDoNivel(p, nivelId).find((x) => x.id === this.ambienteId);
    const familia = p.componentFamilies?.[FAMILIA_SPRINKLER] ?? familiaDaBiblioteca(FAMILIA_SPRINKLER);
    if (!a || !familia) {
      this.env.say(this.t('tl_msg_grade_sem_familia'));
      return;
    }
    const bico = Number(familia.parametros.find((q) => q.id === 'A')?.padrao ?? 90);
    const hInst = alturaBaseDoBicoMm(p, a.peDireito, Number.isFinite(bico) ? bico : 90);
    const posicoes = this.plano.posicoes;
    const ligarRede = Boolean(this.env.options().gradeLigarRede);
    const criados: Id[] = [];
    let resumoRede: string | null = null;
    try {
      this.env.transaction('Grade de chuveiros no ambiente', () => {
        if (!p.componentFamilies?.[FAMILIA_SPRINKLER]) this.env.exec({ type: 'upsertFamily', family: structuredClone(familia) });
        for (const [x, y] of posicoes) {
          const id = makeId('cm');
          criados.push(id);
          this.env.exec({ type: 'addComponent', component: { id, kind: 'component', familyId: FAMILIA_SPRINKLER, typeId: null, levelId: nivelId, x, y, z: 0, rotation: 0, mirrored: false, mark: '', values: { hInst } } });
        }
        if (ligarRede && criados.length > 0) {
          const res = ligarTodasAsPortas(this.env, { ids: criados, nivelId });
          resumoRede = `${criados.length} chuveiro(s): ${res.ligadas} ligado(s), ${res.pendentes} pendente(s).`;
        }
      });
    } catch (e) {
      this.env.say(e instanceof Error ? e.message : String(e));
      return;
    }
    this.reset();
    this.env.say(resumoRede ?? this.hint);
  }
}
