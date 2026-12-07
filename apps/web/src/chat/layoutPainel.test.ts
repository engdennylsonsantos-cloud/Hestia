import { describe, expect, it } from 'vitest';
import {
  CHAT_LARGURA_MAX,
  CHAT_LARGURA_MIN,
  CHAT_LARGURA_PADRAO,
  PALCO_MIN_LARGURA,
  clampLarguraChat,
  larguraChatEfetiva,
} from './layoutPainel.ts';

describe('layoutPainel do assistente', () => {
  it('restringe a largura entre mínimo e máximo com fallback para o padrão', () => {
    expect(clampLarguraChat(NaN)).toBe(CHAT_LARGURA_PADRAO);
    expect(clampLarguraChat(100)).toBe(CHAT_LARGURA_MIN);
    expect(clampLarguraChat(900)).toBe(CHAT_LARGURA_MAX);
    expect(clampLarguraChat(345.4)).toBe(345);
  });

  it('retorna 0 quando fechado e preserva o palco mínimo em 1366×768', () => {
    expect(larguraChatEfetiva(1366, 292, 0, 320, false)).toBe(0);

    // 1366×768 com dock esquerdo padrão (292px): sobra 754px para o palco
    const padrao1366 = larguraChatEfetiva(1366, 292, 0, CHAT_LARGURA_PADRAO, true);
    expect(padrao1366).toBe(320);
    expect(1366 - 292 - padrao1366).toBeGreaterThanOrEqual(PALCO_MIN_LARGURA);

    // 1366×768 com ambos docks abertos (292 + 262): limita a 392px mesmo se usuário pediu 440px
    const apertado1366 = larguraChatEfetiva(1366, 292, 262, 440, true);
    expect(apertado1366).toBe(1366 - 292 - 262 - PALCO_MIN_LARGURA);
    expect(apertado1366).toBeGreaterThanOrEqual(CHAT_LARGURA_MIN);
  });

  it('permite até CHAT_LARGURA_MAX em telas largas', () => {
    expect(larguraChatEfetiva(1920, 292, 262, 440, true)).toBe(CHAT_LARGURA_MAX);
  });
});
