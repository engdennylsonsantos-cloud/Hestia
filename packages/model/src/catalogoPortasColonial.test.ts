import { describe, expect, it } from 'vitest';
import { DEFAULT_OPENING_TYPES, openingFamilyOf, openingTypeIssue } from './index.ts';
import { catalogoPortas } from './catalogoPortas.ts';
import type { Lang } from './i18n.ts';

const NOMES: Record<Lang, string> = {
  pt: 'Porta de giro 2 folhas 140 x 210 colonial',
  en: 'Hinged Door 2 Leaves 140 x 210 Colonial',
  es: 'Puerta batiente 2 hojas 140 x 210 colonial',
  de: 'Drehtür 2 Flügel 140 x 210 Kolonial',
  fr: 'Porte à battant 2 vantaux 140 x 210 coloniale',
  it: 'Porta a battente 2 ante 140 x 210 coloniale',
  pl: 'Drzwi skrzydłowe 2 skrzydła 140 x 210 kolonialne',
};

describe('catálogo de portas: giro 2 folhas 140 x 210 colonial (P-100)', () => {
  const t = catalogoPortas('pt').find((x) => x.id === 'ot_pgiro2_140_colonial')!;

  it('existe com o próximo código livre, medida de folha e família door_double', () => {
    expect(t).toBeDefined();
    expect(t.code).toBe('P-100');
    expect(t.name).toBe(NOMES.pt);
    expect(t.kind).toBe('door');
    expect(t.width).toBeCloseTo(1.4, 9);
    expect(t.height).toBeCloseTo(2.1, 9);
    expect(t.sill).toBe(0);
    expect(t.leaves).toBe(2);
    expect(t.plan).toBe('double');
    expect(t.nominalRef).toBe('leaf');
    expect(t.frameMaterialId).toBe('mat_madeira');
    expect(openingFamilyOf(t)?.id).toBe('door_double');
    expect(openingTypeIssue(t)).toBeNull();
  });

  it('folha de vidro dividida pela grade do caixilho 2 × 4', () => {
    expect(t.leafStyle).toBe('glass');
    expect(t.grid).toEqual({ cols: 2, rows: 4 });
    expect(t.handle).toBe('lever');
  });

  it('nome traduzido nos sete idiomas, sem sobra de português', () => {
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'] as Lang[]) {
      const nome = catalogoPortas(lang).find((x) => x.id === t.id)!.name;
      expect(nome, lang).toBe(NOMES[lang]);
    }
  });

  it('o código P-100 e o id não colidem com os outros tipos do catálogo', () => {
    expect(DEFAULT_OPENING_TYPES.filter((x) => x.code === 'P-100')).toHaveLength(1);
    expect(DEFAULT_OPENING_TYPES.filter((x) => x.id === t.id)).toHaveLength(1);
    expect(DEFAULT_OPENING_TYPES).toHaveLength(207);
  });
});
