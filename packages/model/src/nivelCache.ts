import type { Element, Id, Project } from './types.ts';

/**
 * Cache genérico de elementos por `levelId` indexado por snapshot imutável de `Project`.
 * Cada edição de `ProjectStore` produz um novo objeto `Project`, invalidando automaticamente o cache.
 */
export function criarCachePorNivel<T extends Element & { levelId: Id; order: number }>(
  guard: (e: Element) => e is T,
): (p: Project, levelId: Id) => T[] {
  const porProjeto = new WeakMap<Project, Map<Id, T[]>>();
  return (p: Project, levelId: Id): T[] => {
    let porNivel = porProjeto.get(p);
    if (!porNivel) {
      porNivel = new Map<Id, T[]>();
      for (const e of Object.values(p.elements)) {
        if (!guard(e)) continue;
        const lista = porNivel.get(e.levelId);
        if (lista) lista.push(e);
        else porNivel.set(e.levelId, [e]);
      }
      for (const lista of porNivel.values()) lista.sort((a, b) => a.order - b.order);
      porProjeto.set(p, porNivel);
    }
    return [...(porNivel.get(levelId) ?? [])];
  };
}

/**
 * Cache de todos os elementos de um tipo (ordenados por `order`), indexado por `Project`.
 */
export function criarCacheLista<T extends Element & { order: number }>(
  guard: (e: Element) => e is T,
): (p: Project) => T[] {
  const porProjeto = new WeakMap<Project, T[]>();
  return (p: Project): T[] => {
    let lista = porProjeto.get(p);
    if (!lista) {
      lista = Object.values(p.elements).filter(guard).sort((a, b) => a.order - b.order);
      porProjeto.set(p, lista);
    }
    return [...lista];
  };
}
