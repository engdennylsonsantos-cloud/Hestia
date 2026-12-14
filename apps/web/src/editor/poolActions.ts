import type { Id, Pool, PoolInternal, PoolSpaLink, Project, ProjectStore } from '@hestia/model';
import { isPool, newId, poolResolved, poolTypeOf } from '@hestia/model';

/** Altera campos de uma piscina num único passo de desfazer. */
export function patchPools(store: ProjectStore, ids: Id[], patch: Partial<Pool>, label = 'pro_pool_undo_edit'): void {
  if (ids.length === 0) return;
  store.transaction(label, () => {
    for (const id of ids) store.exec({ type: 'updatePool', id, patch });
    for (const id of ids) syncSpas(store, id);
  });
}

/** Valores derivados do spa encostado (posição, rotação e cota da borda), gravados para a seleção e o 2D concordarem. */
function spaSnapshot(p: Project, spa: Pool): Partial<Pool> | null {
  const r = poolResolved(p, spa);
  if (r === spa) return null;
  return { params: r.params, topOffset: r.topOffset };
}

/** Reposiciona os spas encostados na piscina `hostId` depois que ela mudou (mesmo passo de desfazer). */
function syncSpas(store: ProjectStore, hostId: Id): void {
  for (const el of Object.values(store.project.elements)) {
    if (!isPool(el) || el.spaLink?.hostId !== hostId) continue;
    const snap = spaSnapshot(store.project, el);
    if (snap) store.exec({ type: 'updatePool', id: el.id, patch: snap });
  }
}

/** Encosta (ou solta, com `link` nulo) um spa numa piscina: grava o vínculo e a posição derivada, num passo de desfazer. */
export function setPoolSpaLink(store: ProjectStore, id: Id, link: PoolSpaLink | null, label = 'pro_pool_undo_edit'): void {
  const pool = store.project.elements[id];
  if (!isPool(pool)) return;
  store.transaction(label, () => {
    store.exec({ type: 'updatePool', id, patch: { spaLink: link ?? undefined } });
    if (link) {
      const snap = spaSnapshot(store.project, store.project.elements[id] as Pool);
      if (snap) store.exec({ type: 'updatePool', id, patch: snap });
    }
  });
}

/** Troca um elemento interno da piscina (por id) ou o acrescenta; `null` o remove. */
export function setPoolInternal(store: ProjectStore, id: Id, internalId: string, next: PoolInternal | null, label = 'pro_pool_undo_edit'): void {
  const pool = store.project.elements[id];
  if (!isPool(pool)) return;
  const type = poolTypeOf(store.project.poolTypes, pool.typeId);
  const list = pool.internals ?? type.defaultInternals ?? [];
  const without = list.filter((i) => i.id !== internalId);
  const merged = next ? (list.some((i) => i.id === internalId) ? list.map((i) => (i.id === internalId ? next : i)) : [...without, next]) : without;
  patchPools(store, [id], { internals: merged }, label);
}

/** Altera o tipo da piscina em um passo de desfazer (o tipo é compartilhado por todas as instâncias dele). */
export function editPoolType(store: ProjectStore, id: Id, patch: Record<string, unknown>, label = 'pro_pool_undo_type'): void {
  const pool = store.project.elements[id];
  if (!pool || pool.kind !== 'pool') return;
  const type = poolTypeOf(store.project.poolTypes, pool.typeId);
  const next = { ...type, ...patch } as typeof type;
  store.transaction(label, () => store.exec({ type: 'upsertPoolType', poolType: next }));
}

/** Duplica o tipo da piscina com um nome novo e passa a instância para o tipo novo, num passo de desfazer. */
export function duplicatePoolType(store: ProjectStore, id: Id, name: string): Id | null {
  const pool = store.project.elements[id];
  if (!pool || pool.kind !== 'pool') return null;
  const type = poolTypeOf(store.project.poolTypes, pool.typeId);
  const newTypeId = newId('pool');
  store.transaction('pro_pool_undo_duplicate', () => {
    store.exec({ type: 'upsertPoolType', poolType: { ...type, id: newTypeId, name, code: `${type.code}-COP` } });
    store.exec({ type: 'updatePool', id, patch: { typeId: newTypeId } });
  });
  return newTypeId;
}
