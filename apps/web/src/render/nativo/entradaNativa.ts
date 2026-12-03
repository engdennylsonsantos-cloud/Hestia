/**
 * Entrada de ponteiro da prévia nativa (r14 / FP-10 e FP-12).
 *
 * `repassarInputParaEntrada` (eventosNativos.ts) é sem estado; o que o canvas ganha do navegador e a
 * janela X filha não dá fica aqui, como funções puras e um repassador com o mínimo de estado:
 * - **duplo clique** ("ir ao ponto"): o X só manda down/up; o repassador detecta o par (mesmo botão
 *   esquerdo, ≤ 400 ms, ≤ 6 px) e chama `aoDuploClique` no `up` do segundo clique, na ordem do DOM;
 * - **botão solto fora**: um `move` sem botões durante um arrasto vira `up` (o X pode perder o
 *   release se o app perde o foco no meio do gesto);
 * - **conta-gotas**: o ponto do clique normalizado em 0..1 na área (a mesma conta do canvas).
 *
 * Nada de órbita/pan/zoom aqui: tudo isso continua em `camera/input.ts`.
 */

import type { EventoClique } from '../camera/eventos.ts';
import type { AreaRect } from '../viewport/useViewportRect.ts';
import {
  repassarInputParaEntrada,
  type DonoEntradaNativa,
  type InputRenderNativo,
} from './eventosNativos.ts';

/** Janela de tempo entre dois cliques para valer como duplo clique (ms). */
export const DUPLO_CLIQUE_MS = 400;
/** Distância máxima entre os dois cliques (px CSS). */
export const DUPLO_CLIQUE_PX = 6;

/** O que o repassador usa da entrada de câmera (subset de `EntradaCamera`). */
export interface DonoEntradaComDuplo extends DonoEntradaNativa {
  aoDuploClique?(evento: EventoClique): boolean;
}

/** Ponto em 0..1 dentro da área (o que `escolherMaterialNoPalco` espera). */
export interface PontoNormalizado {
  nx: number;
  ny: number;
}

/**
 * Ponto relativo à área (px CSS) → 0..1, preso às bordas (igual ao `normCoords` do canvas).
 * `null` com área sem tamanho ou ponto não finito.
 */
export function normalizarPontoNaArea(
  ponto: { x: number; y: number },
  area: { width: number; height: number },
): PontoNormalizado | null {
  if (!Number.isFinite(ponto.x) || !Number.isFinite(ponto.y)) return null;
  if (!(area.width > 0) || !(area.height > 0)) return null;
  return {
    nx: Math.min(1, Math.max(0, ponto.x / area.width)),
    ny: Math.min(1, Math.max(0, ponto.y / area.height)),
  };
}

export interface RepassadorInput {
  /** Repassa um `render:input` à entrada de câmera; `true` = encaminhado. */
  repassar(entrada: DonoEntradaComDuplo, input: InputRenderNativo, area: AreaRect): boolean;
  /** Esquece o gesto em andamento (a entrada foi remontada ou a ponte parou). */
  reiniciar(): void;
}

export interface OpcoesRepassador {
  duploMs?: number;
  duploPx?: number;
}

/** Cria o repassador com estado de duplo clique e de arrasto (um por ponte). */
export function criarRepassadorInput(opcoes: OpcoesRepassador = {}): RepassadorInput {
  const duploMs = opcoes.duploMs ?? DUPLO_CLIQUE_MS;
  const duploPx = opcoes.duploPx ?? DUPLO_CLIQUE_PX;
  let ultimoDown: { t: number; x: number; y: number } | null = null;
  let duploPendente = false;
  let arrastando = false;

  const clique = (input: InputRenderNativo, area: AreaRect): EventoClique => ({
    clientX: input.x + area.x,
    clientY: input.y + area.y,
  });

  return {
    reiniciar(): void {
      ultimoDown = null;
      duploPendente = false;
      arrastando = false;
    },
    repassar(entrada, input, area): boolean {
      if (input.kind === 'move' && arrastando && input.buttons === 0) {
        // O release se perdeu: fecha o gesto antes de seguir (a câmera não pode ficar presa).
        arrastando = false;
        repassarInputParaEntrada(entrada, { ...input, kind: 'up', button: null }, area);
      }
      const encaminhado = repassarInputParaEntrada(entrada, input, area);
      if (input.kind === 'down') {
        arrastando = true;
        if (input.button === 0) {
          const anterior = ultimoDown;
          const dupla =
            anterior !== null &&
            input.t - anterior.t <= duploMs &&
            Math.hypot(input.x - anterior.x, input.y - anterior.y) <= duploPx;
          duploPendente = dupla;
          ultimoDown = dupla ? null : { t: input.t, x: input.x, y: input.y };
        } else {
          duploPendente = false;
          ultimoDown = null;
        }
      } else if (input.kind === 'up') {
        arrastando = false;
        if (duploPendente && input.button === 0) {
          entrada.aoDuploClique?.(clique(input, area));
        }
        duploPendente = false;
      }
      return encaminhado;
    },
  };
}
