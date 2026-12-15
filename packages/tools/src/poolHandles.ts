import { dist, type Vec2 } from '@hestia/geom';
import { isPool, poolFrame, poolInternalGeom, poolInternalsOf, poolResolved, poolTypeOf, poolWaterPolygon, type Id, type Pool, type PoolInternal, type PoolSide, type Project } from '@hestia/model';
import { langOf, t as translate } from './i18n.ts';
import { registrarAlcasDeElemento, type GripHold, type GripProvider } from './selectGrips.ts';
import type { PreviewItem, ToolEnv } from './types.ts';

/**
 * Alças dos elementos internos da piscina selecionada (escada, prainha, banco, fundo inclinado): uma alça no centro de
 * cada um. Arrastar escolhe o lado mais próximo e o deslocamento ao longo dele; soltar grava num passo de desfazer.
 */
export interface AlcaDePiscina {
  poolId: Id;
  internalId: string;
  at: Vec2;
}

const selecionadas = (p: Project, ids: readonly Id[]): Pool[] => ids.map((id) => p.elements[id]).filter(isPool).map((x) => poolResolved(p, x));

function centroDoInterno(p: Project, pool: Pool, i: PoolInternal): Vec2 | null {
  const type = poolTypeOf(p.poolTypes, pool.typeId);
  const f = poolFrame(pool, type);
  if (!f) return null;
  const g = poolInternalGeom(f, poolWaterPolygon(pool, type), i);
  const r = g.slice(0, g.length);
  return { x: (r[0]!.x + r[2]!.x) / 2, y: (r[0]!.y + r[2]!.y) / 2 };
}

/** Alças (uma por interno) das piscinas selecionadas. */
export function alcasDePiscina(p: Project, ids: readonly Id[]): AlcaDePiscina[] {
  const out: AlcaDePiscina[] = [];
  for (const pool of selecionadas(p, ids)) {
    const type = poolTypeOf(p.poolTypes, pool.typeId);
    for (const i of poolInternalsOf(pool, type)) {
      const at = centroDoInterno(p, pool, i);
      if (at) out.push({ poolId: pool.id, internalId: i.id, at });
    }
  }
  return out;
}

/** Lado e deslocamento de um ponto do mundo no referencial da piscina: o lado da água mais próximo do ponto. */
export function ladoEDeslocamento(pool: Pool, type: ReturnType<typeof poolTypeOf>, pt: Vec2): { side: PoolSide; offset: number } | null {
  const f = poolFrame(pool, type);
  if (!f) return null;
  const l = f.toLocal(pt);
  const W = f.water;
  const dists: Array<[PoolSide, number]> = [['left', l.x - W.x0], ['right', W.x1 - l.x], ['near', l.y - W.y0], ['far', W.y1 - l.y]];
  dists.sort((a, b) => a[1] - b[1]);
  const side = dists[0]![0];
  const offset = side === 'near' || side === 'far' ? l.x - (W.x0 + W.x1) / 2 : l.y - (W.y0 + W.y1) / 2;
  return { side, offset };
}

function alcaHold(env: ToolEnv, g: AlcaDePiscina): GripHold {
  let alvo: { side: PoolSide; offset: number } | null = null;
  let arrastou = false;
  const atual = (): { pool: Pool; i: PoolInternal } | null => {
    const el = env.project().elements[g.poolId];
    if (!isPool(el)) return null;
    const pool = poolResolved(env.project(), el);
    const i = poolInternalsOf(pool, poolTypeOf(env.project().poolTypes, pool.typeId)).find((x) => x.id === g.internalId);
    return i ? { pool, i } : null;
  };
  return {
    at: g.at,
    keepsFocus: true,
    drag(_p, snap) {
      const a = atual();
      if (!a) return [];
      const type = poolTypeOf(env.project().poolTypes, a.pool.typeId);
      const pt = snap({ ignore: new Set([g.poolId]) });
      alvo = ladoEDeslocamento(a.pool, type, pt);
      arrastou = dist(pt, g.at) > 0.02;
      if (!alvo) return [];
      const f = poolFrame(a.pool, type);
      if (!f) return [];
      const ring = poolInternalGeom(f, poolWaterPolygon(a.pool, type), { ...a.i, ...alvo }).rect;
      const items: PreviewItem[] = [{ kind: 'polygon', ring }];
      return items;
    },
    release() {
      const a = atual();
      if (!a || !alvo || !arrastou) return;
      const lista = (a.pool.internals ?? poolInternalsOf(a.pool, poolTypeOf(env.project().poolTypes, a.pool.typeId))).map((x) => (x.id === g.internalId ? { ...x, side: alvo!.side, offset: alvo!.offset } : x));
      env.transaction(translate(langOf(env), 'tl_pool_undo_internal'), () => env.exec({ type: 'updatePool', id: g.poolId, patch: { internals: lista } }));
    },
  };
}

export const alcaDaPiscina: GripProvider = (env, at) => {
  const tol = 9 * env.metersPerPixel();
  const g = alcasDePiscina(env.project(), env.selection()).find((a) => dist(a.at, at) <= tol);
  return g ? alcaHold(env, g) : null;
};

export function previaDasAlcasDePiscina(env: ToolEnv): PreviewItem[] {
  return alcasDePiscina(env.project(), env.selection()).map((a) => ({ kind: 'point', at: a.at }));
}

let registrada = false;
/** Liga as alças da piscina à ferramenta de seleção (uma vez só). */
export function registrarAlcasDaPiscina(): void {
  if (registrada) return;
  registrada = true;
  registrarAlcasDeElemento(alcaDaPiscina, previaDasAlcasDePiscina);
}
