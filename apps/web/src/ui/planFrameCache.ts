import type { Id, Project } from '@hestia/model';
import type { PlanFrame } from '@hestia/render';

export type AtualizacaoPlanta = Parameters<PlanFrame['update']>[0];

/** Campos do `useUi` estritamente da casca/faixa que não afetam o canvas da planta/3D/corte. */
const CHROME_IGNORE = new Set(['ribbon', 'ribbonBack', 'ribbonMin', 'fileMenu', 'status', 'cursor']);

/**
 * Retorna `true` quando apenas campos visuais da faixa/menu/status/cursor mudaram no store, evitando repintura do
 * canvas WebGL2/2D atrás da interface.
 */
export function somenteChromeDaFaixaMudou<T extends object>(next: T, prev: T): boolean {
  if (next === prev) return true;
  const keys = Object.keys(next) as Array<keyof T>;
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i]!;
    if (CHROME_IGNORE.has(String(k))) continue;
    if (!Object.is(next[k], prev[k])) return false;
  }
  return true;
}

export interface ChaveListaPlanta {
  project: Project;
  version: number;
  levelId: Id;
  contexto: string;
  dinamico: string;
}

const LIMITE_POR_PROJETO = 6;
const cachePorProjeto = new WeakMap<Project, Map<string, AtualizacaoPlanta>>();

function chaveTexto(c: ChaveListaPlanta): string {
  return `${c.version}|${c.levelId}|${c.contexto}|${c.dinamico}`;
}

/**
 * Reaproveita a atualização montada da planta (`PlanFrameUpdate`) quando o objeto `Project`, a versão do modelo, o nível,
 * o contexto da vista e os estados dinâmicos (seleção/hover/prévia) não mudaram.
 */
export function obterOuMontarListaPlanta(
  chave: ChaveListaPlanta,
  montar: () => AtualizacaoPlanta,
): { atualizacao: AtualizacaoPlanta; cacheHit: boolean } {
  let mapa = cachePorProjeto.get(chave.project);
  if (!mapa) {
    mapa = new Map();
    cachePorProjeto.set(chave.project, mapa);
  }
  const key = chaveTexto(chave);
  const existente = mapa.get(key);
  if (existente) {
    // Atualiza ordem LRU
    mapa.delete(key);
    mapa.set(key, existente);
    return { atualizacao: existente, cacheHit: true };
  }
  const construida = montar();
  if (mapa.size >= LIMITE_POR_PROJETO) {
    const maisAntiga = mapa.keys().next().value;
    if (maisAntiga !== undefined) mapa.delete(maisAntiga);
  }
  mapa.set(key, construida);
  return { atualizacao: construida, cacheHit: false };
}
