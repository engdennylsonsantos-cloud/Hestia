import { useSyncExternalStore } from 'react';

let aberto = false;
const ouvintes = new Set<() => void>();

function notificar(): void {
  for (const fn of ouvintes) fn();
}

function assinar(fn: () => void): () => void {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

const atual = (): boolean => aberto;

/** Estado de abertura do dialogo "Renderizar com Blender" (fica fora de `DialogKind`). */
export function useBlenderRenderAberto(): boolean {
  return useSyncExternalStore(assinar, atual, atual);
}

export function abrirBlenderRender(): void {
  if (aberto) return;
  aberto = true;
  notificar();
}

export function fecharBlenderRender(): void {
  if (!aberto) return;
  aberto = false;
  notificar();
}
