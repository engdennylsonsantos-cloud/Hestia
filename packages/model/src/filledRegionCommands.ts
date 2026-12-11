import { levelScope, planScope, sectionScope, type AnnotationList } from './annotations.ts';
import { planAnnotationsOf } from './areaPlan.ts';
import {
  FILLED_REGION_TYPES_DEFAULT,
  filledRegionTypeId,
  filledRegionTypeIssues,
  filledRegionTypesOf,
  type FilledRegionType,
} from './filledRegionTypes.ts';
import { t, type Lang } from './i18n.ts';
import { sectionAnnotationsOf } from './sectionAnnotations.ts';
import type { DetailRegion, Id, Project } from './types.ts';

/** Todas as listas de regiões preenchidas do projeto (níveis, plantas com anotações próprias e cortes). */
export const detailRegionLists = (p: Project): AnnotationList<DetailRegion>[] => [
  ...p.levels.filter((l) => l.detailRegions?.length).map((l) => levelScope(l).detailRegions),
  ...[...(p.areaPlans ?? []), ...(p.planViews ?? [])]
    .filter((a) => planAnnotationsOf(a).detailRegions.length)
    .map((a) => planScope(a).detailRegions),
  ...p.views.filter((v) => sectionAnnotationsOf(v).detailRegions.length).map((v) => sectionScope(v).detailRegions),
];

/** Quantas regiões preenchidas usam cada tipo em todas as vistas do projeto. */
export function filledRegionTypeUsage(p: Project): Record<Id, number> {
  const out: Record<Id, number> = {};
  for (const list of detailRegionLists(p)) {
    for (const r of list.get()) {
      const id = filledRegionTypeId(r);
      out[id] = (out[id] ?? 0) + 1;
    }
  }
  return out;
}

/** Cria ou substitui (pelo id) um tipo de região preenchida. Na primeira edição grava os 14 tipos embutidos junto. */
export function applyUpsertFilledRegionType(p: Project, regionType: FilledRegionType, lang: Lang = 'pt'): void {
  const next: FilledRegionType = { ...regionType, name: regionType.name.trim() };
  const issues = filledRegionTypeIssues(next, lang);
  if (issues.length) throw new Error(issues.join(' '));
  const base = p.filledRegionTypes?.length
    ? p.filledRegionTypes.map((x) => ({ ...x }))
    : FILLED_REGION_TYPES_DEFAULT.map((x) => ({ ...x }));
  if (base.some((x) => x.id !== next.id && x.name.trim().toLowerCase() === next.name.toLowerCase())) {
    throw new Error(t(lang, 'md_frt_name_dup'));
  }
  const at = base.findIndex((x) => x.id === next.id);
  if (at >= 0) base[at] = next;
  else base.push(next);
  p.filledRegionTypes = base;
}

/**
 * Exclui um tipo de região preenchida. Se estiver em uso, exige `reassignTo` (outro tipo existente) e migra todas as
 * regiões dele em todas as vistas no mesmo comando. Nunca exclui o último tipo.
 */
export function applyRemoveFilledRegionType(p: Project, id: Id, reassignTo: Id | undefined, lang: Lang = 'pt'): void {
  const all = filledRegionTypesOf(p);
  if (!all.some((x) => x.id === id)) throw new Error(t(lang, 'md_frt_missing'));
  if (all.length <= 1) throw new Error(t(lang, 'md_frt_last'));
  const used = filledRegionTypeUsage(p)[id] ?? 0;
  if (used > 0) {
    if (!reassignTo || reassignTo === id || !all.some((x) => x.id === reassignTo)) {
      throw new Error(t(lang, 'md_frt_in_use'));
    }
    for (const list of detailRegionLists(p)) {
      const cur = list.get();
      if (!cur.some((r) => filledRegionTypeId(r) === id)) continue;
      list.set(
        cur.map((r) => {
          if (filledRegionTypeId(r) !== id) return r;
          const { color: _c, mask: _m, ...rest } = r;
          void _c;
          void _m;
          return { ...rest, typeId: reassignTo };
        }),
      );
    }
  }
  p.filledRegionTypes = all.filter((x) => x.id !== id).map((x) => ({ ...x }));
}

/** Onde uma região preenchida mora: nível, mais a planta de área/disciplina ou o corte/elevação, quando há. */
export interface DetailRegionLocation {
  region: DetailRegion;
  levelId: Id;
  planId?: Id;
  sectionId?: Id;
}

/**
 * Acha a região pelo id em qualquer vista do projeto (nível, planta de área ou de disciplina, corte/elevação) e devolve
 * os campos que os comandos de anotação pedem. `levelHint` (nível ativo) vale para corte e elevação, que não têm nível
 * próprio; sem ele, usa o primeiro nível do projeto.
 */
export function locateDetailRegion(p: Project, id: Id, levelHint?: Id): DetailRegionLocation | null {
  for (const l of p.levels) {
    const r = l.detailRegions?.find((x) => x.id === id);
    if (r) return { region: r, levelId: l.id };
  }
  for (const a of [...(p.areaPlans ?? []), ...(p.planViews ?? [])]) {
    const r = planAnnotationsOf(a).detailRegions.find((x) => x.id === id);
    if (r) return { region: r, levelId: a.levelId, planId: a.id };
  }
  for (const v of p.views) {
    const r = sectionAnnotationsOf(v).detailRegions.find((x) => x.id === id);
    if (r) return { region: r, levelId: levelHint && p.levels.some((l) => l.id === levelHint) ? levelHint : (p.levels[0]?.id ?? ''), sectionId: v.id };
  }
  return null;
}
