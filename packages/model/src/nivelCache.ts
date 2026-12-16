import type { Element, Id, Project } from './types.ts';

/**
 * Cache genérico de elementos por `levelId` indexado por snapshot imutável de `Project`.
 * Cada edição de `ProjectStore` produz um novo objeto `Project`, invalidando automaticamente o cache.
 * A lista do nível pedido é revalidada antes do uso: se um elemento guardado saiu do projeto, foi trocado ou se
 * entrou elemento novo (mutação no mesmo objeto, comum em testes, importadores e ações que aplicam comandos num
 * clone), o cache é refeito em vez de devolver a lista antiga. `nextOrder` cresce a cada elemento criado, o que
 * pega também a lista que ainda nem existia (nível vazio) quando o primeiro elemento entra.
 */
export function criarCachePorNivel<T extends Element & { levelId: Id; order: number }>(
  guard: (e: Element) => e is T,
): (p: Project, levelId: Id) => T[] {
  const porProjeto = new WeakMap<Project, { stamp: number; porNivel: Map<Id, T[]> }>();
  // Confere só a lista do nível pedido: custo igual ao de percorrer a lista devolvida, então o cache continua valendo.
  const listaValida = (p: Project, lista: T[] | undefined): boolean => {
    if (!lista) return true;
    for (const e of lista) if (p.elements[e.id] !== e) return false;
    return true;
  };
  return (p: Project, levelId: Id): T[] => {
    let hit = porProjeto.get(p);
    if (hit && (hit.stamp !== p.nextOrder || !listaValida(p, hit.porNivel.get(levelId)))) {
      porProjeto.delete(p);
      hit = undefined;
    }
    if (!hit) {
      const porNivel = new Map<Id, T[]>();
      for (const e of Object.values(p.elements)) {
        if (!guard(e)) continue;
        const lista = porNivel.get(e.levelId);
        if (lista) lista.push(e);
        else porNivel.set(e.levelId, [e]);
      }
      for (const lista of porNivel.values()) lista.sort((a, b) => a.order - b.order);
      hit = { stamp: p.nextOrder, porNivel };
      porProjeto.set(p, hit);
    }
    return [...(hit.porNivel.get(levelId) ?? [])];
  };
}

/**
 * Cache de todos os elementos de um tipo (ordenados por `order`), indexado por `Project`. Mesma revalidação do cache
 * por nível: criação (`nextOrder`) e remoção/troca de elemento no mesmo objeto refazem a lista.
 */
export function criarCacheLista<T extends Element & { order: number }>(
  guard: (e: Element) => e is T,
): (p: Project) => T[] {
  const porProjeto = new WeakMap<Project, { stamp: number; lista: T[] }>();
  const listaValida = (p: Project, lista: T[]): boolean => {
    for (const e of lista) if (p.elements[e.id] !== e) return false;
    return true;
  };
  return (p: Project): T[] => {
    let hit = porProjeto.get(p);
    if (hit && (hit.stamp !== p.nextOrder || !listaValida(p, hit.lista))) {
      porProjeto.delete(p);
      hit = undefined;
    }
    if (!hit) {
      const lista = Object.values(p.elements).filter(guard).sort((a, b) => a.order - b.order);
      hit = { stamp: p.nextOrder, lista };
      porProjeto.set(p, hit);
    }
    return [...hit.lista];
  };
}
