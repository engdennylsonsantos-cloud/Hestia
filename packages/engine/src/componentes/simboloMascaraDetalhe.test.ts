import { FAMILIA_ARMARIO, validarFamilia, type Familia, type Simbolo2D } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { resolverSimbolos } from './simbolosResolvidos.ts';

function comSimbolos(...lista: Simbolo2D[]): Familia {
  const f = structuredClone(FAMILIA_ARMARIO);
  f.simbolos = lista;
  return f;
}

describe('símbolos 2D: máscara, tracejado e detalhe (F5)', () => {
  it('resolve região de máscara paramétrica com pontos em metros e flag borda/tracejado', () => {
    const f = comSimbolos({
      id: 'm1',
      nome: 'Máscara',
      vistas: ['planta'],
      plano: 'xy',
      detalhe: ['grosso', 'medio'],
      substituiGeometria: true,
      primitivos: [
        { tipo: 'mascara', pontos: [['0', '0'], ['L', '0'], ['L', 'P'], ['0', 'P']], borda: true, tracejado: true },
        { tipo: 'linha', de: ['0', '0'], ate: ['L', 'P'], tracejado: true },
      ],
    });
    expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
    const r = resolverSimbolos(f, { L: 600, A: 720, P: 400, nPrat: 1 });
    expect(r.ok).toBe(true);
    expect(r.simbolos).toHaveLength(1);
    expect(r.simbolos[0]!.detalhe).toEqual(['grosso', 'medio']);
    expect(r.simbolos[0]!.primitivos[0]).toEqual({
      tipo: 'mascara',
      pontos: [[0, 0], [0.6, 0], [0.6, 0.4], [0, 0.4]],
      borda: true,
      tracejado: true,
    });
    expect(r.simbolos[0]!.primitivos[1]).toEqual({
      tipo: 'linha',
      de: [0, 0],
      ate: [0.6, 0.4],
      tracejado: true,
    });
  });

  it('recusa máscara com menos de 3 pontos na validação e na resolução', () => {
    const f = comSimbolos({
      id: 'm_bad',
      nome: 'Curta',
      vistas: ['planta'],
      plano: 'xy',
      primitivos: [{ tipo: 'mascara', pontos: [['0', '0'], ['100', '0']] }],
    });
    expect(validarFamilia(f).some((p) => p.nivel === 'erro' && p.onde.includes('pontos'))).toBe(true);
    const r = resolverSimbolos(f, { L: 600, A: 720, P: 400, nPrat: 1 });
    expect(r.ok).toBe(false);
    expect(r.simbolos).toEqual([]);
  });
});
