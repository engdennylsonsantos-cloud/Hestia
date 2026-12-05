import { levelElevation, wallHeight, wallTopElevation, wallBaseElevation } from './queries.ts';
import { isWall, type Id, type Project, type Wall } from './types.ts';

/**
 * Menor altura válida entre a base e o topo de uma parede: 1 cm. O topo na base ou abaixo é recusado/avisado em vez
 * de virar uma parede de 1 cm em silêncio (cenários E, F e J da ficha r17).
 */
export const WALL_TOP_MIN = 0.01;

/** Problema da restrição superior de uma parede, ou null quando a cota é válida. */
export type WallTopIssue = 'below-base' | 'level-missing';

/** Dados mínimos da parede para conferir a restrição superior (a candidata ainda pode não estar no projeto). */
type WallTopInput = Pick<Wall, 'levelId' | 'baseOffset' | 'topLevelId' | 'topOffset' | 'height'>;

/**
 * Regra única de coerência do topo da parede:
 * - `level-missing`: o nível de topo apontado não existe no projeto;
 * - `below-base`: o topo (nível + deslocamento, ou a altura sem conexão) fica na base ou abaixo dela (tolerância 1 cm).
 */
export function wallTopIssue(p: Project, w: WallTopInput): WallTopIssue | null {
  const base = levelElevation(p, w.levelId) + w.baseOffset;
  if (w.topLevelId) {
    const top = p.levels.find((l) => l.id === w.topLevelId);
    if (!top) return 'level-missing';
    return top.elevation + w.topOffset <= base + WALL_TOP_MIN ? 'below-base' : null;
  }
  return w.height <= WALL_TOP_MIN ? 'below-base' : null;
}

/** Mudança pedida na restrição superior: nível (null = sem conexão), deslocamento e/ou altura. */
export interface WallTopChange {
  topLevelId: Id | null;
  /** Deslocamento do topo; omitido zera ao trocar de nível e preserva quando o nível é o mesmo. */
  topOffset?: number;
  /** Altura sem conexão; omitida preserva a altura real da parede. */
  height?: number;
}

/** Campos que a mudança escreve na parede. */
export type WallTopPatch = Pick<Wall, 'topLevelId' | 'topOffset' | 'height'>;

export type WallTopResult =
  | { ok: true; patches: Record<Id, WallTopPatch> }
  | { ok: false; id: Id; issue: WallTopIssue };

/**
 * Patch puro da restrição superior (não altera o projeto):
 * - para "sem conexão", grava `height = wallHeight` atual (a parede não "pula" — cenário K);
 * - para um nível, zera `topOffset` ao trocar e preserva quando o nível é o mesmo;
 * - recusa (sem devolver patch algum) quando o topo ficaria na base ou abaixo (cenários E, F e J).
 * Aplicar é responsabilidade de quem chama (`updateElements` no editor).
 */
export function setWallTop(p: Project, ids: readonly Id[], change: WallTopChange): WallTopResult {
  const patches: Record<Id, WallTopPatch> = {};
  for (const id of ids) {
    const w = p.elements[id];
    if (!isWall(w)) continue;
    const sameLevel = (w.topLevelId ?? null) === change.topLevelId;
    const topOffset = change.topLevelId === null ? 0 : change.topOffset ?? (sameLevel ? w.topOffset : 0);
    const height = change.height ?? (change.topLevelId === null ? wallHeight(p, w) : w.height);
    const next: WallTopPatch = { topLevelId: change.topLevelId, topOffset, height };
    const issue = wallTopIssue(p, { levelId: w.levelId, baseOffset: w.baseOffset, ...next });
    if (issue) return { ok: false, id, issue };
    patches[id] = next;
  }
  return { ok: true, patches };
}

/** Cota do topo e da base como a validação/avisos mostram (a altura recortada não esconde o defeito). */
export function wallTopElevations(p: Project, w: WallTopInput): { base: number; top: number } {
  return { base: wallBaseElevation(p, w), top: wallTopElevation(p, w) };
}
