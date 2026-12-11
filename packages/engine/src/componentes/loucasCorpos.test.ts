import { familiaDaBiblioteca } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { malhaDosCorpos } from './corposMalha.ts';
import { resolverFamilia } from './resolver.ts';

describe('L1 — malhas 3D de vasos sanitários e lavatório resolvem sem erro', () => {
  for (const id of ['fam_vaso_sanitario', 'fam_bacia_caixa_acoplada', 'fam_lavatorio'] as const) {
    it(`${id}: resolve corpos e gera malhas sólidas não vazias para todos os tipos`, () => {
      const f = familiaDaBiblioteca(id);
      if (!f) throw new Error(`família ausente: ${id}`);
      for (const tipo of f.tipos) {
        const res = resolverFamilia(f, { tipoId: tipo.id, biblioteca: familiaDaBiblioteca });
        expect(res.erros, `${id}/${tipo.id}`).toEqual([]);
        expect((res.corpos ?? []).length, `${id}/${tipo.id}`).toBeGreaterThan(0);
        const malhas = malhaDosCorpos(res.corpos ?? []);
        expect(malhas.erros, `${id}/${tipo.id}`).toEqual([]);
        expect(malhas.solidas.indices.length, `${id}/${tipo.id}`).toBeGreaterThan(0);
      }
    });
  }
});
