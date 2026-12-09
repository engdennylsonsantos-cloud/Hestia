import type { Vec2 } from '@hestia/geom';
import { ligacoesDoComponenteNoMundo, resolverComponente, sectionFrame, type SectionLine } from '@hestia/engine';
import { isComponent, levelElevation, type Component, type Id, type Project } from '@hestia/model';
import { corCssDoDominio } from '../familia/corDoDominio.ts';
import type { LabelOp, PlanTheme, StrokeOp } from '../plan/types.ts';

/*
 * Apoio visual MEP para corte/elevação (M21): cor do sistema no desenho dos corpos e halos das portas selecionadas.
 */

const anelTz = (c: Vec2, r: number, n = 20): Vec2[] =>
  Array.from({ length: n }, (_, k) => ({
    x: c.x + r * Math.cos((2 * Math.PI * k) / n),
    y: c.y + r * Math.sin((2 * Math.PI * k) / n),
  }));

/** Cor de exibição (#rrggbb) do sistema MEP do componente (ou do domínio da 1ª ligação); `undefined` fora de MEP. */
export function corSistemaNoCorte(p: Project, componentId: Id | undefined): string | undefined {
  if (!componentId) return undefined;
  const c = p.elements[componentId];
  if (!isComponent(c)) return undefined;
  for (const cx of Object.values(c.ligacoes ?? {})) {
    if (!cx.sistemaId) continue;
    const sis = p.sistemasMep?.[cx.sistemaId];
    if (sis?.cor) return sis.cor;
    if (sis?.dominio) return corCssDoDominio(sis.dominio);
  }
  const fam = p.componentFamilies?.[c.familyId];
  const dom = fam?.ligacoes?.[0]?.dominio;
  return dom ? corCssDoDominio(dom) : undefined;
}

/** Resolve cor de preenchimento e contorno do corpo MEP respeitando sistema e clareamento. */
export function estiloMepNoCorte(
  p: Project,
  componentId: Id | undefined,
  fundoPadrao: string,
  bordaPadrao: string,
  ptColor?: string | null,
): { fundo: string; borda: string } {
  const sys = corSistemaNoCorte(p, componentId);
  return { fundo: ptColor ?? sys ?? fundoPadrao, borda: sys ?? bordaPadrao };
}

/** Projeta um ponto do mundo no plano `(t, z, prof)` da linha de corte. */
export function projetarMundoNoCorte(plano: SectionLine, pt: readonly [number, number, number]): { t: number; z: number; prof: number } {
  const { d, n } = sectionFrame(plano);
  const dx = (pt[0] ?? 0) - plano.a.x;
  const dy = (pt[1] ?? 0) - plano.a.y;
  return { t: dx * d.x + dy * d.y, z: pt[2] ?? 0, prof: dx * n.x + dy * n.y };
}

/** Lista as portas no mundo de `c` com a cota Z ajustada pela elevação do nível (mesmo mundo da geometria do corte). */
export function ligacoesNoCorteDoComponente(p: Project, c: Component) {
  const res = resolverComponente(p, c);
  const elev = levelElevation(p, c.levelId);
  return ligacoesDoComponenteNoMundo(res, c).map((l) => ({
    ...l,
    posicaoCorte: [l.posicaoMundo[0], l.posicaoMundo[1], l.posicaoMundo[2] + elev] as const,
  }));
}

/** Halos e setas das ligações MEP selecionadas ou abertas dos componentes selecionados em `(t, z)`. */
export function halosLigacaoNoCorte(
  p: Project,
  plano: SectionLine,
  highlight: { selection: Id[]; hover: Id | null; ligacao?: { componentId: Id; ligacaoId: string } | null },
  zoom: number,
  theme: PlanTheme,
  hidden?: ReadonlySet<Id>,
): { strokes: StrokeOp[]; labels: LabelOp[] } {
  const strokes: StrokeOp[] = [];
  const labels: LabelOp[] = [];
  const { d, length } = sectionFrame(plano);
  const rSel = 10 / Math.max(zoom, 1);
  const rAberto = 6 / Math.max(zoom, 1);
  const seta = 22 / Math.max(zoom, 1);

  const selLig = highlight.ligacao;
  const alvoIds = new Set<Id>(highlight.selection);
  if (selLig) alvoIds.add(selLig.componentId);

  for (const id of alvoIds) {
    if (hidden?.has(id)) continue;
    const c = p.elements[id];
    if (!isComponent(c)) continue;
    const ligs = ligacoesNoCorteDoComponente(p, c);
    for (const l of ligs) {
      const mv = projetarMundoNoCorte(plano, l.posicaoCorte);
      if (mv.prof < -0.1 || mv.prof > plano.depth + 0.1 || mv.t < -0.1 || mv.t > length + 0.1) continue;
      const centro = { x: mv.t, y: mv.z };
      const selecionada = selLig?.componentId === id && selLig.ligacaoId === l.id;
      if (selecionada) {
        strokes.push(
          { pts: anelTz(centro, rSel), closed: true, widthPx: 2, color: theme.select, alpha: 1 },
          { pts: anelTz(centro, rSel * 0.5), closed: true, widthPx: 1.5, color: theme.select, alpha: 1 },
        );
        const dt = l.direcaoMundo[0] * d.x + l.direcaoMundo[1] * d.y;
        const dz = l.direcaoMundo[2];
        const nd = Math.hypot(dt, dz);
        if (nd > 0.2) {
          strokes.push({ pts: [centro, { x: mv.t + (dt / nd) * seta, y: mv.z + (dz / nd) * seta }], closed: false, widthPx: 2, color: theme.select, alpha: 1 });
        }
        const estado = c.ligacoes?.[l.id] ? 'Conectada' : 'Livre';
        labels.push({ at: centro, text: `${l.nome}: ${estado}`, tone: 'info' });
      } else if (!c.ligacoes?.[l.id]) {
        strokes.push({ pts: anelTz(centro, rAberto), closed: true, widthPx: 1.4, color: corCssDoDominio(l.dominio), alpha: 0.9 });
      }
    }
  }
  return { strokes, labels };
}
