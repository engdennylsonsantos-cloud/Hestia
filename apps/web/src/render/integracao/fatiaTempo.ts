/**
 * Fatiador cooperativo de trabalho na thread principal (0.2.8 — B3).
 *
 * Mantém cada fatia em <= 6 ms (folga abaixo da meta de 8 ms e bem longe dos 50 ms de
 * LongTask) cedendo entre passos por `MessageChannel` (macrotarefa imediata no navegador /
 * WebKitGTK, sem o clamp de 4 ms de `setTimeout` aninhado).
 */

export const FATIA_TEMPO_MAX_MS = 6;

export interface ControleFatiaTempo {
  /** Duração máxima de cada fatia síncrona antes de ceder a thread (ms). */
  fatiaMs?: number;
  /** Função injetável para ceder o turno (padrão `cederThread`). */
  ceder?: () => Promise<void>;
  /** Cancelamento cooperativo: ao retornar `true`, interrompe o trabalho imediatamente. */
  cancelado?: () => boolean;
}

const agora = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

/** Cede a thread principal até a próxima macrotarefa para eventos/pintura da UI. */
export function cederThread(): Promise<void> {
  if (typeof MessageChannel === 'function') {
    return new Promise<void>((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.onmessage = null;
        ch.port1.close();
        ch.port2.close();
        resolve();
      };
      ch.port2.postMessage(null);
    });
  }
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

export class FatiadorTempo {
  readonly fatiaMs: number;
  private readonly ceder: () => Promise<void>;
  private readonly relogio: () => number;
  private inicio: number;
  cedidas = 0;
  maiorFatiaMs = 0;

  constructor(
    opcoes: Pick<ControleFatiaTempo, 'fatiaMs' | 'ceder'> & { agora?: () => number } = {},
  ) {
    this.fatiaMs = Math.max(1, opcoes.fatiaMs ?? FATIA_TEMPO_MAX_MS);
    this.ceder = opcoes.ceder ?? cederThread;
    this.relogio = opcoes.agora ?? agora;
    this.inicio = this.relogio();
  }

  deveCeder(): boolean {
    return this.relogio() - this.inicio >= this.fatiaMs;
  }

  /**
   * Cede quando o orçamento da fatia estourou; devolve `false` quando cancelado (antes ou logo
   * depois de ceder) para interromper sem desperdício.
   */
  async cederSePreciso(cancelado?: () => boolean): Promise<boolean> {
    if (cancelado?.()) return false;
    const decorrido = this.relogio() - this.inicio;
    if (decorrido < this.fatiaMs) return true;
    if (decorrido > this.maiorFatiaMs) this.maiorFatiaMs = decorrido;
    await this.ceder();
    this.inicio = this.relogio();
    this.cedidas += 1;
    return !cancelado?.();
  }
}
