import { criarCorpoPadrao, FAMILIA_FORMATO, FAMILIA_VERSAO, validarFamilia, type Familia } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { normalizarModeloParaMalha } from '../../../../apps/web/src/ui/familia/importarMalhaCorpo.ts';
import { esticarCoordenadaPorZona, malhaImportada } from './corposMalhaImportada.ts';
import { malhaDosCorpos } from './corposMalha.ts';
import { resolverFamilia } from './resolver.ts';

function caixaMalhaFamilia(larg = 400, prof = 200, alt = 300): Familia {
  const base = criarCorpoPadrao('malha', 'corpo_malha');
  // Cria um prisma dividido ao meio no eixo X (0, 0.02, 0.08, 0.10 m) para medir a preservação das pontas rígidas.
  const xs = [0, 0.02, 0.08, 0.1];
  const posicoes: number[] = [];
  for (const z of [0, 0.1]) {
    for (const y of [0, 0.1]) {
      for (const x of xs) posicoes.push(x, y, z);
    }
  }
  base.forma = {
    tipo: 'malha',
    largura: 'L',
    profundidade: 'P',
    altura: 'A',
    posicoes,
    indices: [
      0, 1, 5, 0, 5, 4,
      1, 2, 6, 1, 6, 5,
      2, 3, 7, 2, 7, 6,
      8, 12, 13, 8, 13, 9,
      9, 13, 14, 9, 14, 10,
      10, 14, 15, 10, 15, 11,
      0, 8, 11, 0, 11, 3,
      3, 11, 15, 3, 15, 7,
    ],
    dimensaoBase: [0.1, 0.1, 0.1],
    ancoras: { xMin: 0.2, xMax: 0.8, yMin: 0.2, yMax: 0.8, zMin: 0.2, zMax: 0.8 },
  };
  return {
    formato: FAMILIA_FORMATO,
    versao: FAMILIA_VERSAO,
    id: 'fam_malha_teste',
    nome: 'Malha teste',
    categoria: 'equipamento',
    disciplina: 'eletrico',
    descricao: 'Corpo em malha importada com conectores paramétricos.',
    unidade: 'mm',
    hospedagem: 'parede',
    origem: 'canto',
    parametros: [
      { id: 'L', nome: 'Largura', tipo: 'comprimento', escopo: 'instancia', padrao: larg, min: 100, max: 2000, grupo: 'Dimensões' },
      { id: 'P', nome: 'Profundidade', tipo: 'comprimento', escopo: 'instancia', padrao: prof, min: 100, max: 2000, grupo: 'Dimensões' },
      { id: 'A', nome: 'Altura', tipo: 'comprimento', escopo: 'instancia', padrao: alt, min: 100, max: 2000, grupo: 'Dimensões' },
    ],
    planos: [],
    pecas: [],
    corpos: [base],
    ligacoes: [
      { id: 'saida', nome: 'Saída', dominio: 'eletroduto', secao: 'redonda', posicao: ['L', 'P / 2', 'A / 2'], direcao: ['1', '0', '0'], diametro: '25', fluxo: 'ambos' },
    ],
    aninhados: [],
    ferragens: [],
    tipos: [{ id: 'p', nome: 'Padrão', valores: { L: larg, P: prof, A: alt } }],
    tipoPadrao: 'p',
  };
}

describe('malha importada com 27 zonas e conectores paramétricos (F6)', () => {
  it('estica o miolo preservando exatamente as pontas rígidas nos 3 eixos', () => {
    expect(esticarCoordenadaPorZona(0.015, 0.1, 0.5, 0.2, 0.8)).toBeCloseTo(0.015, 6);
    expect(esticarCoordenadaPorZona(0.02, 0.1, 0.5, 0.2, 0.8)).toBeCloseTo(0.02, 6);
    expect(esticarCoordenadaPorZona(0.08, 0.1, 0.5, 0.2, 0.8)).toBeCloseTo(0.48, 6);
    expect(esticarCoordenadaPorZona(0.09, 0.1, 0.5, 0.2, 0.8)).toBeCloseTo(0.49, 6);

    const fam = caixaMalhaFamilia(600, 300, 400);
    expect(validarFamilia(fam).filter((p) => p.nivel === 'erro')).toEqual([]);
    const res = resolverFamilia(fam);
    expect(res.erros).toEqual([]);
    expect(res.caixaCorpos!.max).toEqual([0.6, 0.3, 0.4]);
    expect(res.ligacoes![0]!.posicao).toEqual([0.6, 0.15, 0.2]);

    const malha = malhaImportada(res.corpos![0]!.forma as Parameters<typeof malhaImportada>[0]);
    for (let i = 0; i + 2 < malha.normals.length; i += 3) {
      expect(Math.hypot(malha.normals[i]!, malha.normals[i + 1]!, malha.normals[i + 2]!)).toBeCloseTo(1, 5);
    }
    // Ponto da borda esquerda (0.02 m) continua exatamente em 0.02 m mesmo quando L = 600 mm.
    expect(malha.positions[3]).toBeCloseTo(0.02, 6);
    // Ponto da borda direita (0.08 m, 0.02 m da ponta) acompanha L - 0.02 = 0.58 m.
    expect(malha.positions[6]).toBeCloseTo(0.58, 6);
  });

  it('normaliza ImportedModel transformado e aceita recorte booleano por vazio (CSG)', () => {
    const modelo = {
      name: 'bloco',
      sourceFileName: 'bloco.glb',
      sourceFormat: 'glb' as const,
      defs: [
        {
          id: 'm1',
          name: 'bloco',
          positions: new Float32Array([0, 0, 0, 0.4, 0, 0, 0.4, 0.4, 0, 0, 0.4, 0, 0, 0, 0.4, 0.4, 0, 0.4, 0.4, 0.4, 0.4, 0, 0.4, 0.4]),
          normals: new Float32Array(24),
          uvs: new Float32Array(16),
          indices: new Uint32Array([
            0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
            1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
          ]),
          groups: [],
        },
      ],
      instances: [{ defId: 'm1', transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1] }],
      materials: [],
      textures: [],
      warnings: [],
      stats: { vertices: 8, triangles: 12, definitions: 1, instances: 1, textures: 0, sourceBytes: 0, ms: 1 },
    };
    const forma = normalizarModeloParaMalha(modelo, 'bloco.glb');
    expect(typeof forma).toBe('object');
    if (typeof forma === 'string') return;
    expect(forma.dimensaoBase).toEqual([0.4, 0.4, 0.4]);

    const fam = caixaMalhaFamilia(400, 400, 400);
    fam.corpos![0]!.forma = { ...forma, largura: 'L', profundidade: 'P', altura: 'A' };
    fam.corpos!.push({
      id: 'furo',
      nome: 'Furo',
      papel: 'generico',
      vazio: true,
      forma: { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: '100', altura: '100' }, comprimento: '600' },
      quadro: { origem: ['200', '200', '-100'] },
    });
    const res = resolverFamilia(fam);
    expect(res.erros).toEqual([]);
    const m = malhaDosCorpos(res.corpos!);
    expect(m.erros).toEqual([]);
    expect(m.solidas.indices.length / 3).toBeGreaterThan(12);
  });
});
