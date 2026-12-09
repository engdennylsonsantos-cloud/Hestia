import { resolverComponente } from '@hestia/engine';
import type { Vec2 } from '@hestia/geom';
import { levelElevation, newId, normalizarAngulo, zInicialNoNivel, type Component, type Familia } from '@hestia/model';
import { ToolBase } from './base.ts';
import { pegadaPreviewItems } from './componentGhost.ts';
import { pontoDoTresD } from './planoTresD.ts';
import { pontoDaVista } from './planoVista.ts';
import type { PointerInfo, SegmentoPrevia3D } from './types.ts';

/** Passo do giro por tecla: 90° anti-horário. */
const PASSO = Math.PI / 2;

/**
 * Ferramenta Componente (Revit: Place Component): a família e o tipo vêm das opções; o fantasma da pegada segue o
 * cursor e o clique insere uma instância no nível ativo. Fica ativa para colocar várias; R gira 90° (Shift+R −90°),
 * M espelha e Esc sai. Sem família escolhida (ou fora do projeto) nada é inserido.
 */
export class ComponentTool extends ToolBase {
  readonly id = 'component';
  readonly label = 'Componente';
  readonly hint = 'Componente: escolha a família, clique para inserir. R gira 90°, Shift+R −90°, M espelha. Esc sai.';
  readonly pick3d = true;
  readonly hover3d = true;
  private rotation = 0;
  private mirrored = false;
  private lastPointer: PointerInfo | null = null;
  private ultimo3d: [number, number, number] | null = null;

  preview3d(): SegmentoPrevia3D[] {
    return this.ultimo3d ? [{ a: this.ultimo3d, b: this.ultimo3d, point: this.ultimo3d }] : [];
  }

  protected reset(): void {
    this.items = [];
    this.inf = null;
    this.lastPointer = null;
    this.rotation = 0;
    this.mirrored = false;
  }

  protected busy(): boolean {
    return false;
  }

  override start(): void {
    super.start();
    this.avisoDaFamilia();
  }

  /** Família do projeto escolhida nas opções, ou null (com a mensagem correspondente na barra de status). */
  private familia(): Familia | null {
    const id = this.env.options().componentFamilyId;
    if (!id) {
      this.env.say('mov_aviso_sem_familia');
      return null;
    }
    const familia = this.env.project().componentFamilies?.[id];
    if (!familia) {
      this.env.say('mov_familia_nao_encontrada_projeto');
      return null;
    }
    return familia;
  }

  /** Aviso de abertura sem mexer na prévia (a família pode ser escolhida depois, na barra de opções). */
  private avisoDaFamilia(): void {
    const id = this.env.options().componentFamilyId;
    if (!id) this.env.say('mov_aviso_sem_familia');
    else if (!this.env.project().componentFamilies?.[id]) this.env.say('mov_familia_nao_encontrada_projeto');
  }

  /**
   * Instância de prévia (id fixo) ou a que será inserida, na posição e com a rotação/espelho correntes. Luminária de
   * teto nasce presa ao forro do nível (`zInicialNoNivel`); piso, parede e móveis continuam em z = 0.
   */
  private draft(familia: Familia, at: Vec2, id: string, zRelOverride?: number): Component {
    const base: Component = {
      id,
      kind: 'component',
      familyId: familia.id,
      typeId: this.env.options().componentTypeId ?? null,
      levelId: this.env.levelId(),
      x: at.x,
      y: at.y,
      z: zRelOverride ?? 0,
      rotation: this.rotation,
      mirrored: this.mirrored,
      values: undefined,
      mark: '',
      order: 0,
    };
    if (zRelOverride !== undefined) return base;
    const z = zInicialNoNivel(this.env.project(), familia, base.levelId, resolverComponente(this.env.project(), base).env);
    return z === null ? base : { ...base, z };
  }

  /** Redesenha a prévia na última posição do ponteiro (depois de girar ou espelhar). */
  private refreshPreview(): void {
    if (this.lastPointer) this.move(this.lastPointer);
  }

  override move(p: PointerInfo): void {
    this.raw = p.raw;
    this.lastPointer = p;
    this.items = [];
    const familia = this.familia();
    if (!familia) {
      this.inf = null;
      return;
    }
    const inf = this.snap(p);
    if (this.env.section?.()?.line) {
      this.ultimo3d = null;
      const m = 0.15;
      this.items.push(
        {
          kind: 'polygon',
          ring: [
            { x: inf.point.x - m, y: inf.point.y - m },
            { x: inf.point.x + m, y: inf.point.y - m },
            { x: inf.point.x + m, y: inf.point.y + m },
            { x: inf.point.x - m, y: inf.point.y + m },
          ],
          dashed: true,
        },
        { kind: 'point', at: inf.point },
      );
      return;
    }
    if (p.ray3d || p.hitZ !== undefined) {
      const pt = this.resolverPonto3d(p);
      this.ultimo3d = pt;
      const c = this.draft(familia, { x: pt[0], y: pt[1] }, 'preview', pt[2] - levelElevation(this.env.project(), this.env.levelId()));
      this.items.push(...pegadaPreviewItems(this.env.project(), c), { kind: 'point', at: { x: pt[0], y: pt[1] } });
      return;
    }
    this.ultimo3d = null;
    const c = this.draft(familia, inf.point, 'preview');
    this.items.push(...pegadaPreviewItems(this.env.project(), c), { kind: 'point', at: inf.point });
  }

  private resolverPonto3d(p: PointerInfo): [number, number, number] {
    const raio = p.ray3d ?? { origem: [p.raw.x, p.raw.y, (p.hitZ ?? levelElevation(this.env.project(), this.env.levelId())) + 10] as const, direcao: [0, 0, -1] as const };
    return pontoDoTresD(this.env, raio, { travarZ: p.ctrl, ultimoPonto: this.ultimo3d ?? undefined, candidatosSuperficie: p.superficies3d }).ponto;
  }

  override click(p: PointerInfo): void {
    this.move(p);
    const familia = this.familia();
    if (!familia) return;
    const at = this.inf?.point ?? p.raw;
    let c: Component;
    if (this.env.section?.()?.line) {
      const pt = pontoDaVista(this.env, at);
      const zRel = pt.z - levelElevation(this.env.project(), this.env.levelId());
      c = this.draft(familia, { x: pt.x, y: pt.y }, newId('cm'), zRel);
    } else if (p.ray3d || p.hitZ !== undefined) {
      const pt = this.resolverPonto3d(p);
      const zRel = pt[2] - levelElevation(this.env.project(), this.env.levelId());
      c = this.draft(familia, { x: pt[0], y: pt[1] }, newId('cm'), zRel);
    } else {
      c = this.draft(familia, at, newId('cm'));
    }
    try {
      this.env.transaction('Inserir componente', () => this.env.exec({ type: 'addComponent', component: c }));
    } catch (e) {
      this.env.say(e instanceof Error ? e.message : String(e));
      return;
    }
    this.env.say(`${familia.nome} inserido. Clique para inserir outro; Esc sai.`);
  }

  /** R gira 90° anti-horário (sentido 1) ou horário (sentido −1). */
  rotate(sentido: 1 | -1 = 1): void {
    this.rotation = normalizarAngulo(this.rotation + sentido * PASSO);
    this.refreshPreview();
  }

  /** M espelha a instância no eixo local X. */
  mirror(): void {
    this.mirrored = !this.mirrored;
    this.refreshPreview();
  }

  /** Espaço também gira (Revit: Place Component), além de R/Shift+R. */
  override space(): void {
    this.rotate(1);
  }

  /** Atalhos da ferramenta: R/Shift+R giram, M espelha. */
  key(tecla: string, shift = false): boolean {
    const k = tecla.toLowerCase();
    if (k === 'r') {
      this.rotate(shift ? -1 : 1);
      return true;
    }
    if (k === 'm') {
      this.mirror();
      return true;
    }
    return false;
  }
}
