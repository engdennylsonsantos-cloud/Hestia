import { describe, expect, it } from 'vitest';
import { ribbonTxt } from './i18n-extra.ts';
import { ITENS_PONTO_ELETRICO, nomeDoPonto, type DefinicaoPontoEletrico } from './pontoEletrico.ts';

/*
 * Ficha M51: os nove itens do menu "Ponto elétrico" são rótulos dinâmicos (`t(def.pt, def.en)`), que o check estático não vê.
 * Cada PT precisa de linha no `ribbon-i18n-4.json` com ES/DE/FR/IT/PL preenchidos, senão a faixa cai no inglês.
 */

const IDIOMAS = ['es', 'de', 'fr', 'it', 'pl'] as const;

describe('M51: rótulos do menu Ponto elétrico', () => {
  it('são nove itens, com PT e EN reais', () => {
    expect(ITENS_PONTO_ELETRICO).toHaveLength(9);
    for (const def of ITENS_PONTO_ELETRICO) {
      expect(def.pt, def.id).not.toBe('');
      expect(def.en, def.id).not.toBe('');
      expect(def.en, def.id).not.toBe(def.pt);
    }
  });

  it('cada item tem tradução nos cinco idiomas provisórios', () => {
    for (const def of ITENS_PONTO_ELETRICO) {
      for (const lang of IDIOMAS) {
        const texto = ribbonTxt(def.pt, lang);
        expect(texto, `${def.id}/${lang}`).toBeTruthy();
      }
    }
  });

  it('nomeDoPonto usa o par PT/EN e o JSON no resto', () => {
    const tomada = ITENS_PONTO_ELETRICO.find((d) => d.id === 'pontoTomada') as DefinicaoPontoEletrico;
    expect(nomeDoPonto(tomada, 'pt')).toBe('Tomada');
    expect(nomeDoPonto(tomada, 'en')).toBe('Outlet');
    expect(nomeDoPonto(tomada, 'es')).toBe('Toma de corriente');
    expect(nomeDoPonto(tomada, 'de')).toBe('Steckdose');
  });
});
