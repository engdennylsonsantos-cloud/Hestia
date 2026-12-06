import type { RelogioSessao } from './boot.ts';

/** Espera do `ping` da salvaguarda do primeiro quadro. */
export const PING_VIGIA_MS = 2_000;

/** O que a salvaguarda precisa da sessão (sem depender da classe). */
export interface AlvoVigia {
  relogio: RelogioSessao;
  timeoutPreparoMs: number;
  /** A preparação vigiada ainda é a atual e continua em `preparing`, sem reinício já feito. */
  aindaVale: () => boolean;
  pingar?: (ms: number) => Promise<boolean>;
  reiniciar?: (motivo: string) => Promise<unknown>;
  /** Marca o reinício único e refaz a preparação com o prazo que sobrou do teto. */
  aoReiniciar: (prazoRestanteMs: number) => Promise<void>;
  /** Ainda em `preparing` depois do reinício (a vista pode ter fechado no meio). */
  seguePreparando: () => boolean;
  marcarReinicio: () => void;
}

/**
 * Salvaguarda do renderizador travado (a captura cancelada deixava o processo mudo). Com o teto total do primeiro
 * quadro em `timeoutPreparoMs` (60 s): a 40 % do teto sem primeiro quadro manda um `ping`; sem `pong`, reinicia o
 * processo UMA vez e refaz a preparação com o que restar do mesmo teto (o reinício não zera o relógio); com `pong`
 * não reinicia. No teto o erro "o primeiro frame não chegou a tempo" aparece de qualquer forma.
 * Devolve o cancelamento do ponto de verificação (1º quadro, falha, fechamento, reinício ou nova preparação).
 */
export function agendarVigia(a: AlvoVigia): () => void {
  const marco = Math.round(a.timeoutPreparoMs * 0.4);
  let timer: unknown = a.relogio.setTimeout(() => {
    timer = null;
    if (!a.aindaVale() || !a.pingar || !a.reiniciar) return;
    const { pingar, reiniciar } = a;
    void (async () => {
      const vivo = await pingar(PING_VIGIA_MS).catch(() => false);
      if (!a.aindaVale() || vivo) return;
      a.marcarReinicio();
      await reiniciar('o primeiro quadro não chegou e o renderizador não respondeu ao ping').catch(() => undefined);
      if (!a.seguePreparando()) return;
      await a.aoReiniciar(Math.max(a.timeoutPreparoMs - marco - PING_VIGIA_MS, 1_000));
    })();
  }, marco);
  return () => {
    if (timer === null) return;
    a.relogio.clearTimeout(timer);
    timer = null;
  };
}
