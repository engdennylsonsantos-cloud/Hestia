/**
 * Cálculo da largura do painel lateral do assistente (0.2.9 · E2).
 *
 * Garante que o painel caiba confortavelmente em 1366×768 junto dos docks laterais
 * sem esmagar o palco do desenho (`PALCO_MIN_LARGURA`).
 */

export const CHAT_LARGURA_MIN = 280;
export const CHAT_LARGURA_MAX = 440;
export const CHAT_LARGURA_PADRAO = 320;
export const PALCO_MIN_LARGURA = 420;

export function clampLarguraChat(valor: number): number {
  if (!Number.isFinite(valor)) return CHAT_LARGURA_PADRAO;
  return Math.round(Math.min(CHAT_LARGURA_MAX, Math.max(CHAT_LARGURA_MIN, valor)));
}

export function larguraChatEfetiva(
  viewportW: number,
  leftW: number,
  rightW: number,
  desejada: number,
  aberto: boolean,
): number {
  if (!aberto) return 0;
  const alvo = clampLarguraChat(desejada);
  if (!Number.isFinite(viewportW) || viewportW <= 0) return alvo;
  const maxDisponivel = Math.max(CHAT_LARGURA_MIN, Math.floor(viewportW - leftW - rightW - PALCO_MIN_LARGURA));
  return Math.min(alvo, maxDisponivel);
}
