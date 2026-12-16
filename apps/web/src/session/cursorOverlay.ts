/**
 * Cursores ghost em planta (D3): cada sessão tem um cursor próprio, desenhado como ponto colorido + rótulo + trilha
 * curta. É OBSERVABILIDADE: nada aqui move o ponteiro real, altera a seleção do humano ou captura o mouse.
 *
 * Puro de propósito: a conversão de mundo para tela vem por `toScreen` (o mesmo `worldToScreen` do `@hestia/render`),
 * então o módulo é testável sem carregar o renderizador.
 */

import type { SessionInfo } from '@hestia/action-api';

export interface WorldPoint {
  readonly x: number;
  readonly y: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface GhostInput {
  readonly session: SessionInfo;
  /** Trilha em coordenadas de mundo, da mais antiga para a mais nova. */
  readonly trail: readonly WorldPoint[];
  toScreen(point: WorldPoint): ScreenPoint;
}

export interface GhostOptions {
  /** Vista ativa do humano; o cursor de sessão é de planta. */
  readonly view: 'plan' | '3d' | 'section';
  readonly levelId: string;
  readonly width: number;
  readonly height: number;
  /** Margem (px) em que o cursor ainda conta como dentro da vista. */
  readonly margin?: number;
  /** Pontos da trilha desenhados (os mais recentes). */
  readonly maxTrail?: number;
}

export interface GhostCursor {
  readonly id: string;
  readonly name: string;
  /** `#rrggbb` da sessão. */
  readonly color: string;
  readonly label: string;
  readonly screen: ScreenPoint;
  readonly trail: readonly ScreenPoint[];
  /** `false` quando o cursor está fora da vista (a UI pode esconder o rótulo). */
  readonly inside: boolean;
}

const PADRAO_TRILHA = 8;
const PADRAO_MARGEM = 24;

/** Cursores visíveis na vista ativa, ordenados por id (ordem estável para o teste e para o desenho). */
export function ghostCursors(inputs: readonly GhostInput[], options: GhostOptions): readonly GhostCursor[] {
  const maxTrail = nonNegativeInt(options.maxTrail, PADRAO_TRILHA);
  const margem = nonNegativeInt(options.margin, PADRAO_MARGEM);
  if (options.view !== 'plan') return [];
  const visiveis: GhostCursor[] = [];
  for (const entrada of inputs) {
    const { session } = entrada;
    if (!session.cursor.visible) continue;
    if (session.view.kind !== 'plan') continue;
    if (session.view.levelId !== undefined && session.view.levelId !== options.levelId) continue;
    const screen = entrada.toScreen({ x: session.cursor.x, y: session.cursor.y });
    const inicio = Math.max(0, entrada.trail.length - maxTrail);
    const trail = entrada.trail.slice(inicio).map((p) => entrada.toScreen(p));
    visiveis.push({
      id: session.id,
      name: session.name,
      color: session.color,
      label: session.cursor.label?.trim() || session.name,
      screen,
      trail,
      inside:
        screen.x >= -margem &&
        screen.y >= -margem &&
        screen.x <= options.width + margem &&
        screen.y <= options.height + margem,
    });
  }
  visiveis.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return visiveis;
}

function nonNegativeInt(valor: number | undefined, padrao: number): number {
  if (valor === undefined) return padrao;
  if (!Number.isInteger(valor) || valor < 0) throw new Error(`valor inválido: ${valor}`);
  return valor;
}
