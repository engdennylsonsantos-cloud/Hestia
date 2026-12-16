import { levelScope, planScope, sectionScope, type AnnotationList } from './annotations.ts';
import { planAnnotationsOf } from './areaPlan.ts';
import { sectionAnnotationsOf } from './sectionAnnotations.ts';
import { LINE_STYLE_FINA, LINE_STYLES_DEFAULT, detailLineStyleId, lineStyleIssues, lineStylesOf, type LineStyle } from './lineStyles.ts';
import { storedProjectionLists } from './projections.ts';
import type { DetailLine, Id, Project } from './types.ts';
import { t, type Lang } from './i18n.ts';

/** Todas as listas de linhas de detalhe do projeto (níveis, plantas com anotações próprias e cortes), para trocas em massa. */
export const detailLineLists = (p: Project): AnnotationList<DetailLine>[] => [
  ...p.levels.filter((l) => l.detailLines?.length).map((l) => levelScope(l).detailLines),
  ...[...(p.areaPlans ?? []), ...(p.planViews ?? [])].filter((a) => planAnnotationsOf(a).detailLines.length).map((a) => planScope(a).detailLines),
  ...p.views.filter((v) => sectionAnnotationsOf(v).detailLines.length).map((v) => sectionScope(v).detailLines),
];

/** Quantas linhas de detalhe e projeções GRAVADAS usam cada estilo (linhas de arquivo antigo contam pelo equivalente). */
export function lineStyleUsage(p: Project): Record<Id, number> {
  const out: Record<Id, number> = {};
  for (const list of detailLineLists(p)) for (const l of list.get()) out[detailLineStyleId(l)] = (out[detailLineStyleId(l)] ?? 0) + 1;
  for (const list of storedProjectionLists(p)) for (const proj of list) out[proj.styleId] = (out[proj.styleId] ?? 0) + 1;
  return out;
}

/** Cria ou substitui (pelo id) um estilo. O primeiro uso grava junto os embutidos, para o projeto passar a ter a lista completa. */
export function applyUpsertLineStyle(p: Project, style: LineStyle, lang: Lang = 'pt'): void {
  const next: LineStyle = { ...style, name: style.name.trim() };
  const issues = lineStyleIssues(next, lang);
  if (issues.length) throw new Error(issues.join(' '));
  const base = p.lineStyles?.length ? [...p.lineStyles] : LINE_STYLES_DEFAULT.map((s) => ({ ...s }));
  if (base.some((s) => s.id !== next.id && s.name.trim().toLowerCase() === next.name.toLowerCase())) throw new Error(t(lang, 'md_ls_name_dup'));
  const at = base.findIndex((s) => s.id === next.id);
  if (at >= 0) base[at] = next;
  else base.push(next);
  p.lineStyles = base;
}

/**
 * Exclui um estilo. Em uso, exige `reassignTo` (outro estilo existente): as linhas passam para ele no mesmo comando.
 * Nunca exclui o último estilo.
 */
export function applyRemoveLineStyle(p: Project, id: Id, reassignTo: Id | undefined, lang: Lang = 'pt'): void {
  const all = lineStylesOf(p);
  if (!all.some((s) => s.id === id)) throw new Error(t(lang, 'md_ls_missing'));
  if (all.length <= 1) throw new Error(t(lang, 'md_ls_last'));
  const used = lineStyleUsage(p)[id] ?? 0;
  if (used > 0) {
    if (!reassignTo || reassignTo === id || !all.some((s) => s.id === reassignTo)) throw new Error(t(lang, 'md_ls_in_use'));
    for (const list of detailLineLists(p)) {
      const cur = list.get();
      if (!cur.some((l) => detailLineStyleId(l) === id)) continue;
      list.set(cur.map((l) => {
        if (detailLineStyleId(l) !== id) return l;
        const { style: _legacy, ...rest } = l;
        void _legacy;
        return { ...rest, styleId: reassignTo };
      }));
    }
    // Projeções entre plantas: o estilo excluído passa para o escolhido no mesmo passo de desfazer.
    for (const level of p.levels) {
      if (level.projections?.some((x) => x.styleId === id)) {
        p.levels = p.levels.map((l) => (l.id === level.id ? { ...l, projections: l.projections!.map((x) => (x.styleId === id ? { ...x, styleId: reassignTo } : x)) } : l));
      }
    }
    for (const pv of p.planViews ?? []) {
      if (!pv.projections?.some((x) => x.styleId === id)) continue;
      p.planViews = (p.planViews ?? []).map((x) => (x.id === pv.id ? { ...x, projections: x.projections!.map((y) => (y.styleId === id ? { ...y, styleId: reassignTo } : y)) } : x));
    }
  }
  p.lineStyles = all.filter((s) => s.id !== id).map((s) => ({ ...s }));
  if (p.filledRegionTypes?.some((rt) => rt.borderStyleId === id)) {
    const fallback =
      reassignTo && reassignTo !== id && p.lineStyles.some((s) => s.id === reassignTo)
        ? reassignTo
        : p.lineStyles.find((s) => s.id === LINE_STYLE_FINA)?.id ?? p.lineStyles[0]?.id ?? null;
    p.filledRegionTypes = p.filledRegionTypes.map((rt) =>
      rt.borderStyleId === id ? { ...rt, borderStyleId: fallback } : rt,
    );
  }
}
