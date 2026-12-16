import { describe, expect, it } from 'vitest';
import { DE_CDIM_HIDRAULICA, EN_CDIM_HIDRAULICA, ES_CDIM_HIDRAULICA, FR_CDIM_HIDRAULICA, IT_CDIM_HIDRAULICA, PL_CDIM_HIDRAULICA, PT_CDIM_HIDRAULICA } from './mep029-hidraulica.ts';

/* Shard do painel do dimensionamento hidráulico (frente c-dimens): as sete línguas têm exatamente as mesmas chaves. */

const DICIONARIOS = {
  pt: PT_CDIM_HIDRAULICA,
  en: EN_CDIM_HIDRAULICA,
  es: ES_CDIM_HIDRAULICA,
  de: DE_CDIM_HIDRAULICA,
  fr: FR_CDIM_HIDRAULICA,
  it: IT_CDIM_HIDRAULICA,
  pl: PL_CDIM_HIDRAULICA,
};

describe('shard cdim (dimensionamento hidráulico)', () => {
  it('tem as mesmas chaves nas sete línguas', () => {
    const chaves = Object.keys(PT_CDIM_HIDRAULICA).sort();
    for (const [lang, dic] of Object.entries(DICIONARIOS)) expect(Object.keys(dic).sort(), lang).toEqual(chaves);
  });

  it('não deixa texto vazio e mantém o prefixo da frente', () => {
    for (const [lang, dic] of Object.entries(DICIONARIOS)) {
      for (const [chave, texto] of Object.entries(dic)) {
        expect(texto.trim(), `${lang}:${chave}`).not.toBe('');
        expect(chave.startsWith('cdim_'), `${lang}:${chave}`).toBe(true);
      }
    }
  });

  it('mantém os marcadores de quantidade nas frases com número', () => {
    expect(PT_CDIM_HIDRAULICA.cdim_status_aplicado).toContain('{n}');
    expect(PT_CDIM_HIDRAULICA.cdim_sec_resultado).toContain('{n}');
    expect(PT_CDIM_HIDRAULICA.cdim_sec_resultado).toContain('{s}');
    expect(PT_CDIM_HIDRAULICA.cdim_limite_ud_dn).toContain('{dn}');
  });
});
