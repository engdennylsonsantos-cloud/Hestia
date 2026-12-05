// Topo real da parede cortina (decisão 0056): a altura da grade e o perfil superior dependem de quem a parede está anexada (telhado,
// piso, laje) e isso só o motor sabe calcular (`wallZRange`). O modelo recebe esse cálculo por um provedor que o motor instala, para a
// grade que ele resolve (linhas geradas, células, esquadrias) ser a MESMA que o kernel desenha. Sem provedor (testes do modelo sozinho)
// vale a altura do próprio modelo, como antes.

import { current, isDraft } from 'immer';
import { wallHeight } from './queries.ts';
import type { ProfilePoint, Project, Wall } from './types.ts';

/** Cota e topo reais de uma parede cortina: altura máxima (a do perfil, quando há) e o perfil superior relativo à base. */
export interface TopoDaCortina {
  height: number;
  /** Perfil superior `(t, h)` relativo à base; ausente se o topo é reto. */
  profile?: ProfilePoint[];
}

export type ProvedorTopoCortina = (p: Project, w: Wall) => TopoDaCortina | null;

let provedor: ProvedorTopoCortina | null = null;

/** O motor instala aqui o cálculo do topo real (`null` desinstala). */
export function definirProvedorTopoCortina(f: ProvedorTopoCortina | null): void {
  provedor = f;
}

/** A parede tem topo ou base que o motor deriva de outro elemento (telhado, piso, laje) ou perfil superior editado? Só estas pedem o cálculo. */
export function topoDerivado(w: Wall): boolean {
  return w.attachTopToRoof === true || w.attachTopToFloor === true || w.attachBottomToFloor === true || (w.topProfile !== null && w.topProfile !== undefined && w.sag === 0);
}

/** Topo real da cortina; `null` quando o topo é reto na altura do modelo (sem anexos nem perfil) ou o motor não instalou o provedor. */
export function topoDaCortina(p: Project, w: Wall): TopoDaCortina | null {
  if (!provedor || !topoDerivado(w)) return null;
  // Dentro de um comando o projeto é um rascunho (immer): o motor guarda os telhados resolvidos por objeto de projeto, e o rascunho tem a mesma
  // identidade antes e depois da mudança. O instantâneo muda quando algo mudou, então o cálculo nunca vem de um telhado velho.
  if (isDraft(p)) {
    const base = current(p) as Project;
    const parede = base.elements[w.id];
    return provedor(base, (parede ?? current(w)) as Wall);
  }
  return provedor(p, w);
}

/** Altura da grade da cortina (m): a máxima do topo real, ou a do modelo se o topo é reto. É a mesma `height` que o kernel recebe. */
export function alturaDaCortina(p: Project, w: Wall): number {
  return topoDaCortina(p, w)?.height ?? wallHeight(p, w);
}

/**
 * Menor altura do topo (m acima da base) no trecho `[s0, s1]` do eixo: o limite para uma esquadria que ocupa esse trecho. Sem perfil vale a
 * altura da grade. Num degrau do perfil (dois pontos no mesmo `t`) vale o lado que entra no trecho.
 */
export function topoMinimoNoTrecho(topo: TopoDaCortina | null, alturaReta: number, s0: number, s1: number): number {
  const perfil = topo?.profile;
  if (!perfil || perfil.length < 2) return topo?.height ?? alturaReta;
  const em = (x: number, lado: -1 | 1): number => {
    for (let k = 0; k + 1 < perfil.length; k++) {
      const a = perfil[k]!;
      const b = perfil[k + 1]!;
      if (b.t - a.t < 1e-9) continue;
      const dentro = lado < 0 ? a.t < x - 1e-9 && x <= b.t + 1e-9 : a.t <= x + 1e-9 && x < b.t - 1e-9;
      if (dentro) return a.h + ((b.h - a.h) * (x - a.t)) / (b.t - a.t);
    }
    return lado < 0 ? perfil[0]!.h : perfil[perfil.length - 1]!.h;
  };
  const xs = [s0, s1, ...perfil.map((q) => q.t).filter((t) => t > s0 + 1e-9 && t < s1 - 1e-9)];
  let min = Infinity;
  for (const x of xs) {
    for (const lado of [-1, 1] as const) {
      if ((x <= s0 + 1e-9 && lado < 0) || (x >= s1 - 1e-9 && lado > 0)) continue;
      min = Math.min(min, em(x, lado));
    }
  }
  return min;
}
