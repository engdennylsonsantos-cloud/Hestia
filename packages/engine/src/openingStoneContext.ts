import { pointInPolygon, type Polygon } from '@hestia/geom';
import {
  floorPolygon,
  floorsOnLevel,
  openingSillBoardSpec,
  openingThresholdSpec,
  type Floor,
  type Id,
  type Opening,
  type OpeningSillBoardSpec,
  type OpeningThresholdSpec,
  type OpeningType,
  type Project,
} from '@hestia/model';
import { enclosedRooms, roomAt } from './enclosed.ts';
import { pointAt, type WallFrame } from './frame.ts';

/** Classificação geométrica dos dois lados da parede no ponto da abertura. */
export interface ContextoPedraAbertura {
  /** Verdadeiro quando exatamente um lado da abertura está dentro de piso/ambiente fechado e o outro é exterior. */
  externa: boolean;
  /** Verdadeiro quando ambos os lados são interiores e os pisos diferem em tipo/acabamento (ex.: sala ↔ banheiro). */
  trocaPiso: boolean;
}

export const SEM_CONTEXTO_PEDRA: ContextoPedraAbertura = { externa: false, trocaPiso: false };

interface NivelStoneCache {
  pisos: Floor[];
  rooms: Polygon[] | null;
}

const stoneLevelCache = new WeakMap<Project, Map<Id, NivelStoneCache>>();

function levelStoneData(p: Project, levelId: Id): NivelStoneCache {
  let porNivel = stoneLevelCache.get(p);
  if (!porNivel) {
    porNivel = new Map();
    stoneLevelCache.set(p, porNivel);
  }
  let entry = porNivel.get(levelId);
  if (!entry) {
    entry = { pisos: floorsOnLevel(p, levelId), rooms: null };
    porNivel.set(levelId, entry);
  }
  return entry;
}

function getRooms(p: Project, levelId: Id, cache: NivelStoneCache): Polygon[] {
  if (cache.rooms === null) cache.rooms = enclosedRooms(p, levelId);
  return cache.rooms;
}

function floorFinishKey(p: Project, fl: Floor | undefined): string | null {
  if (!fl) return null;
  const ft = p.floorTypes[fl.typeId];
  const topMat = ft?.layers[0]?.materialId ?? '';
  return `${fl.typeId}|${topMat}`;
}

/**
 * Avalia no plano horizontal se uma abertura está na envoltória externa ou em transição entre pisos diferentes.
 * Em parede avulsa (sem pisos e sem recintos fechados no nível), devolve `{ externa: false, trocaPiso: false }`
 * para não gerar pedras automáticas fora de contexto.
 */
export function contextoPedraDaAbertura(
  p: Project | undefined,
  o: Pick<Opening, 'offset'> | undefined,
  f: WallFrame | undefined,
): ContextoPedraAbertura {
  if (!p || !o || !f) return SEM_CONTEXTO_PEDRA;
  const levelId = f.wall.levelId;
  const cache = levelStoneData(p, levelId);
  const pisos = cache.pisos;
  if (pisos.length === 0 && getRooms(p, levelId, cache).length === 0) return SEM_CONTEXTO_PEDRA;

  const folga = 0.15;
  const atA = pointAt(f, o.offset, f.sHi + folga);
  const atB = pointAt(f, o.offset, f.sLo - folga);

  const floorA = pisos.find((fl) => pointInPolygon(atA, floorPolygon(fl)));
  const floorB = pisos.find((fl) => pointInPolygon(atB, floorPolygon(fl)));
  const rooms = floorA === undefined || floorB === undefined ? getRooms(p, levelId, cache) : null;
  const roomA = floorA !== undefined ? null : roomAt(rooms!, atA);
  const roomB = floorB !== undefined ? null : roomAt(rooms!, atB);

  const insideA = floorA !== undefined || roomA !== null;
  const insideB = floorB !== undefined || roomB !== null;
  if (insideA !== insideB) return { externa: true, trocaPiso: false };
  if (!insideA) return SEM_CONTEXTO_PEDRA;

  const keyA = floorFinishKey(p, floorA);
  const keyB = floorFinishKey(p, floorB);
  const trocaPiso = keyA !== keyB && (keyA !== null || keyB !== null);
  return { externa: false, trocaPiso };
}

/** Resolve especificação efetiva de peitoril para uma janela levando em conta `onlyExternal` e `sillStoneEnabled`. */
export function resolverPeitorilDaAbertura(
  t: Pick<OpeningType, 'kind' | 'sillBoard' | 'leaves'>,
  o?: Pick<Opening, 'sillStoneEnabled'>,
  ctx: ContextoPedraAbertura = SEM_CONTEXTO_PEDRA,
): OpeningSillBoardSpec | null {
  if (t.kind !== 'window' || t.leaves === 0) return null;
  if (o?.sillStoneEnabled === false) return null;
  if (o?.sillStoneEnabled === true) return openingSillBoardSpec(t, true);
  const spec = openingSillBoardSpec(t, false);
  if (!spec) return null;
  if (spec.onlyExternal && !ctx.externa) return null;
  return spec;
}

/** Resolve especificação efetiva de soleira para uma porta levando em conta `autoRule` e `thresholdEnabled`. */
export function resolverSoleiraDaAbertura(
  t: Pick<OpeningType, 'kind' | 'threshold' | 'leaves' | 'plan'>,
  o?: Pick<Opening, 'thresholdEnabled'>,
  ctx: ContextoPedraAbertura = SEM_CONTEXTO_PEDRA,
): OpeningThresholdSpec | null {
  if (t.kind !== 'door' || t.leaves === 0 || t.plan === 'garage') return null;
  if (o?.thresholdEnabled === false) return null;
  if (o?.thresholdEnabled === true) return openingThresholdSpec(t, true);
  const spec = openingThresholdSpec(t, false);
  if (!spec) return null;
  if (spec.autoRule === 'external_or_floor_change' && !ctx.externa && !ctx.trocaPiso) return null;
  return spec;
}
