import type { Vec2 } from '@hestia/geom';
import {
  FILLED_REGION_TYPE_DEFAULT,
  detailRegionArea,
  filledRegionTypesOf,
  formatQuantity,
  locateDetailRegion,
  newId,
  unitsOf,
  type Command,
  type DetailRegion,
  type Id,
  type Project,
} from '@hestia/model';
import { refuse as refuseBase } from './perimeterCommitShared.ts';
import type { CommitPerimeterOptions, CommitPerimeterResult } from './perimeterCommitTypes.ts';
import { t as translate, type Lang } from './i18n.ts';

/** Tipo pedido se existir na família do projeto; senão o padrão (`Sólida`) ou o primeiro tipo. */
function pickRegionType(p: Project, want?: Id): Id {
  const all = filledRegionTypesOf(p);
  if (want && all.some((x) => x.id === want)) return want;
  return all.find((x) => x.id === FILLED_REGION_TYPE_DEFAULT)?.id ?? all[0]!.id;
}

const areaOf = (p: Project, boundary: Vec2[], holes: Vec2[][], lang: Lang): string =>
  formatQuantity(unitsOf(p, lang), 'area', detailRegionArea({ boundary, holes }));

/**
 * Região preenchida a partir do contorno do esboço (externo e furos). Criando, vira `addDetailRegion` na vista de
 * `opts` (`levelId`, e `planId` ou `sectionId` quando a região mora na planta de área, de disciplina ou no corte);
 * editando, `updateDetailRegion` na vista onde a região já mora, só com contorno e furos no patch (tipo e posição ficam).
 */
export function commitRegion(
  p: Project,
  s: { editing?: string },
  outer: Vec2[],
  holes: Vec2[][],
  opts: CommitPerimeterOptions,
  lang: Lang = 'pt',
): CommitPerimeterResult {
  const boundary = outer.map((v) => ({ ...v }));
  const inner = holes.map((h) => h.map((v) => ({ ...v })));
  if (s.editing) {
    const at = locateDetailRegion(p, s.editing, opts.levelId);
    if (!at) return refuseBase(translate(lang, 'tl_msg_region_not_found'));
    const patch: Partial<DetailRegion> = { boundary, holes: inner.length ? inner : undefined };
    const cmd: Command = {
      type: 'updateDetailRegion',
      levelId: at.levelId,
      ...(at.planId ? { planId: at.planId } : {}),
      ...(at.sectionId ? { sectionId: at.sectionId } : {}),
      id: s.editing,
      patch,
    };
    return { ok: true, id: s.editing, commands: [cmd], message: translate(lang, 'tl_msg_region_updated', { area: areaOf(p, boundary, inner, lang) }) };
  }
  const levelId = opts.levelId;
  if (!levelId) return refuseBase(translate(lang, 'tl_msg_no_level'));
  if (!p.levels.some((l) => l.id === levelId)) return refuseBase(translate(lang, 'tl_msg_level_missing'));
  const item: DetailRegion = {
    id: newId('dr'),
    boundary,
    ...(inner.length ? { holes: inner } : {}),
    typeId: pickRegionType(p, opts.typeId),
    ...(opts.position === 'back' ? { position: 'back' as const } : {}),
  };
  const cmd: Command = {
    type: 'addDetailRegion',
    levelId,
    ...(opts.planId ? { planId: opts.planId } : {}),
    ...(opts.sectionId ? { sectionId: opts.sectionId } : {}),
    item,
  };
  return { ok: true, id: item.id, commands: [cmd], message: translate(lang, 'tl_msg_region_created', { area: areaOf(p, boundary, inner, lang) }) };
}
