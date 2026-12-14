// Grade configurável da parede cortina (ficha d10-cortina): módulo regular automático (montantes distribuídos por igual
// na largura, com módulo alvo) e travessa principal alinhada a um nível escolhido (ou a uma altura sobre a base do tipo).
// Puro e compartilhado entre o resolvedor do modelo e o adaptador do kernel, para a prévia ser o resultado.

import { wallBaseElevation } from './queries.ts';
import type { Id, Project, Wall } from './types.ts';
import { eixoEfetivo, linhasGeradas, TOL_SOLDA } from './curtainGrade.ts';
import { CURTAIN_MIN_REMAINDER, type CurtainSpec, type GridAxisSpec } from './wallCurtainTypes.ts';

/** Resultado do módulo regular: nº de módulos, módulo efetivo (m) e posições internas das linhas (m). */
export interface ModuloRegularResultado {
  count: number;
  modulo: number;
  posicoes: number[];
}

/**
 * Distribui os montantes por igual na largura: o menor nº inteiro de módulos que fica abaixo ou igual ao alvo
 * (como "distância máxima", mas com todos os módulos iguais). Comprimento/alvo inválido devolve um módulo só.
 */
export function moduloRegular(comprimento: number, alvo: number): ModuloRegularResultado {
  if (!(comprimento > 0) || !Number.isFinite(comprimento) || !(alvo > 0) || !Number.isFinite(alvo)) {
    return { count: 1, modulo: Math.max(0, Number.isFinite(comprimento) ? comprimento : 0), posicoes: [] };
  }
  const count = Math.max(1, Math.ceil(comprimento / alvo - 1e-9));
  const modulo = comprimento / count;
  const posicoes = Array.from({ length: count - 1 }, (_, i) => modulo * (i + 1));
  return { count, modulo, posicoes };
}

/** Eixo U efetivo do tipo: com `regularModule`, vira distância máxima com o alvo (todos os módulos iguais). */
export function eixoUEfetivoCurtain(spec: CurtainSpec, base: GridAxisSpec = spec.u): GridAxisSpec {
  const alvo = spec.regularModule;
  if (alvo === undefined || !(Number.isFinite(alvo) && alvo > 0)) return base;
  return {
    mode: 'maxDistance',
    distance: alvo,
    ...(base.offset !== undefined ? { offset: base.offset } : {}),
    ...(base.angle !== undefined ? { angle: base.angle } : {}),
  };
}

/** Altura (m, sobre a base da parede) escolhida para a travessa principal: nível do projeto ou valor direto. */
export function alturaTravessaPrincipal(p: Project, w: Pick<Wall, 'levelId' | 'baseOffset'>, spec: CurtainSpec): number | null {
  if (typeof spec.mainTransomHeight === 'number' && Number.isFinite(spec.mainTransomHeight) && spec.mainTransomHeight > TOL_SOLDA) {
    return spec.mainTransomHeight;
  }
  if (spec.mainTransomLevelId) {
    const nivel = p.levels.find((l) => l.id === spec.mainTransomLevelId);
    if (!nivel) return null;
    const h = nivel.elevation - wallBaseElevation(p, w as Pick<Wall, 'levelId' | 'baseOffset' | 'topLevelId' | 'topOffset' | 'height'>);
    if (h > TOL_SOLDA) return h;
  }
  return null;
}

/**
 * Eixo V efetivo do tipo: com a travessa principal escolhida dentro da altura, converte o eixo em manual já com as
 * posições geradas mais a travessa (assim o modelo e o kernel recebem exatamente a mesma linha).
 */
export function eixoVEfetivoCurtain(
  p: Project,
  w: Pick<Wall, 'levelId' | 'baseOffset' | 'topLevelId' | 'topOffset' | 'height'>,
  spec: CurtainSpec,
  H: number,
  base: GridAxisSpec = spec.v,
): GridAxisSpec {
  const h = alturaTravessaPrincipal(p, w, spec);
  if (h === null || !(H > 0) || h <= TOL_SOLDA || h >= H - TOL_SOLDA) return base;
  const r = spec.minRemainder ?? CURTAIN_MIN_REMAINDER;
  const pos = [...linhasGeradas(H, base, r), h].sort((a, b) => a - b);
  const unicas: number[] = [];
  for (const x of pos) {
    if (!(x > TOL_SOLDA && x < H - TOL_SOLDA)) continue;
    const ultimo = unicas[unicas.length - 1];
    if (ultimo === undefined || x - ultimo > TOL_SOLDA) unicas.push(x);
    else if (Math.abs(x - h) <= TOL_SOLDA) unicas[unicas.length - 1] = h;
  }
  return { mode: 'manual', positions: unicas, anchor: 'start' };
}

/** Eixos U e V efetivos do tipo com as sobrescritas da instância já mescladas (campo a campo). */
export function eixosEfetivosCurtain(
  p: Project,
  w: Pick<Wall, 'levelId' | 'baseOffset' | 'topLevelId' | 'topOffset' | 'height'>,
  spec: CurtainSpec,
  H: number,
  gridInst?: { u?: Partial<GridAxisSpec>; v?: Partial<GridAxisSpec> },
): { u: GridAxisSpec; v: GridAxisSpec } {
  return {
    u: eixoUEfetivoCurtain(spec, eixoEfetivo(spec.u, gridInst?.u)),
    v: eixoVEfetivoCurtain(p, w, spec, H, eixoEfetivo(spec.v, gridInst?.v)),
  };
}

/** Id de referência de um nível (reexportado para a UI). */
export type NivelTravessa = Id;
