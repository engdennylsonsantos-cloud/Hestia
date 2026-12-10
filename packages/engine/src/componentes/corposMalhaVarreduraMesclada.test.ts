import {
  adicionarPontoCaminho,
  criarCorpoPadrao,
  definirPerfil,
  definirRaio,
  exportarFamilias,
  FAMILIA_FORMATO,
  FAMILIA_VERSAO,
  lerArquivo,
  renomearParametro,
  serializar,
  validarFamilia,
  type Familia,
} from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { volumeDaMalha } from './corposCsg.ts';
import { malhaDosCorpos } from './corposMalha.ts';
import { resolverFamilia } from './resolver.ts';

function familiaBase(): Familia {
  return {
    formato: FAMILIA_FORMATO,
    versao: FAMILIA_VERSAO,
    id: 'fam_f1_teste',
    nome: 'Teste F1',
    categoria: 'conexao_tubo',
    unidade: 'mm',
    hospedagem: 'nivel',
    origem: 'centro',
    parametros: [
      { id: 'L', nome: 'Largura', tipo: 'comprimento', escopo: 'instancia', padrao: 300 },
      { id: 'A', nome: 'Altura', tipo: 'comprimento', escopo: 'instancia', padrao: 300 },
      { id: 'P', nome: 'Profundidade', tipo: 'comprimento', escopo: 'instancia', padrao: 300 },
      { id: 'DA', nome: 'Diâmetro A', tipo: 'comprimento', escopo: 'tipo', padrao: 100 },
      { id: 'DB', nome: 'Diâmetro B', tipo: 'comprimento', escopo: 'tipo', padrao: 50 },
    ],
    planos: [],
    pecas: [],
    aninhados: [],
    ferragens: [],
    tipos: [{ id: 'p', nome: 'Padrão', valores: { DA: 100, DB: 50 } }],
    corpos: [
      {
        id: 'c1',
        nome: 'Curva com redução',
        papel: 'conexao',
        quadro: { origem: ['0', '0', '0'] },
        forma: {
          tipo: 'varreduraMesclada',
          perfilA: { tipo: 'circulo', diametro: 'DA', segmentos: '64' },
          perfilB: { tipo: 'circulo', diametro: 'DB', segmentos: '64' },
          caminho: { pontos: [['0', '0', '0'], ['0', '0', '400']] },
        },
      },
    ],
  };
}

describe('F1 — varredura mesclada', () => {
  it('tronco reto coincide com volume analítico de tronco de cone', () => {
    const f = familiaBase();
    const res = resolverFamilia(f);
    expect(res.erros).toEqual([]);
    const malha = malhaDosCorpos(res.corpos ?? []);
    expect(malha.erros).toEqual([]);
    const vol = volumeDaMalha(malha.solidas);
    const esperado = (Math.PI * 0.4 * (0.05 * 0.05 + 0.05 * 0.025 + 0.025 * 0.025)) / 3;
    expect(vol).toBeGreaterThan(0);
    expect(Math.abs(vol - esperado) / esperado).toBeLessThan(0.01);
  });

  it('suporta caminho curvo com raio, perfis diferentes e edição no modelo', () => {
    const f = familiaBase();
    f.corpos = [criarCorpoPadrao('varreduraMesclada', 'c2')];
    expect(adicionarPontoCaminho(f, 'c2', ['300', '300', '200'])).toBeNull();
    expect(definirRaio(f, 'c2', 2, '60')).toBeNull();
    expect(definirPerfil(f, 'c2', { tipo: 'retangulo', largura: 'DA', altura: 'DB', raio: '6' }, 'B')).toBeNull();
    expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);

    const res = resolverFamilia(f);
    expect(res.erros).toEqual([]);
    const malha = malhaDosCorpos(res.corpos ?? []);
    expect(malha.erros).toEqual([]);
    expect(malha.solidas.indices.length).toBeGreaterThan(200);
    expect(volumeDaMalha(malha.solidas)).toBeGreaterThan(0);

    const texto = serializar(exportarFamilias([f]));
    const imp = lerArquivo(texto);
    expect(imp.ignoradas).toEqual([]);
    expect(imp.familias[0]?.corpos?.[0]?.forma.tipo).toBe('varreduraMesclada');

    expect(renomearParametro(f, 'DB', 'D_FIM')).toBeNull();
    const forma = f.corpos[0]!.forma;
    expect(forma.tipo === 'varreduraMesclada' && forma.perfilB.tipo === 'retangulo' ? forma.perfilB.altura : null).toBe('D_FIM');
  });

  it('recusa perfil com furo em varredura mesclada', () => {
    const f = familiaBase();
    const erro = definirPerfil(f, 'c1', { tipo: 'anel', diametroExterno: '60', diametroInterno: '40' }, 'A');
    expect(erro).not.toBeNull();
  });
});
