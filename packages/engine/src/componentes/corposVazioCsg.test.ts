import {
  createEmptyProject,
  FAMILIA_FORMATO,
  FAMILIA_VERSAO,
  makeLevel,
  type Component,
  type Corpo,
  type Familia,
} from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { volumeDaMalha } from './corposCsg.ts';
import { malhaDosCorpos } from './corposMalha.ts';
import { malhaDoComponente } from './instancia.ts';
import { resolverFamilia } from './resolver.ts';

function familiaBase(corpos: Corpo[], pecas: Familia['pecas'] = []): Familia {
  return {
    formato: FAMILIA_FORMATO,
    versao: FAMILIA_VERSAO,
    id: 'fam_f2_vazio',
    nome: 'Teste F2',
    categoria: 'loucas',
    unidade: 'mm',
    hospedagem: 'nivel',
    origem: 'centro',
    parametros: [
      { id: 'L', nome: 'Largura', tipo: 'comprimento', escopo: 'instancia', padrao: 400 },
      { id: 'A', nome: 'Altura', tipo: 'comprimento', escopo: 'instancia', padrao: 400 },
      { id: 'P', nome: 'Profundidade', tipo: 'comprimento', escopo: 'instancia', padrao: 400 },
    ],
    planos: [],
    pecas,
    aninhados: [],
    ferragens: [],
    tipos: [{ id: 'p', nome: 'Padrão', valores: {} }],
    corpos,
  };
}

describe('F2 — subtração booleana de corpos vazios', () => {
  it('vazio cilíndrico subtrai o volume exato de um bloco sólido e vai também para vazios', () => {
    const f = familiaBase([
      {
        id: 'bloco',
        nome: 'Bloco',
        papel: 'corpo',
        quadro: { origem: ['0', '0', '0'] },
        forma: { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: '400', altura: '400' }, comprimento: '400' },
      },
      {
        id: 'furo',
        nome: 'Furo',
        papel: 'generico',
        vazio: true,
        quadro: { origem: ['0', '0', '-50'] },
        forma: { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: '200', segmentos: '32' }, comprimento: '500' },
      },
    ]);
    const res = resolverFamilia(f);
    expect(res.erros).toEqual([]);
    const m = malhaDosCorpos(res.corpos ?? []);
    expect(m.erros).toEqual([]);
    expect(m.vazios.indices.length).toBeGreaterThan(0);

    const vBloco = 0.4 * 0.4 * 0.4;
    const vFuro = Math.PI * 0.1 * 0.1 * 0.4;
    const vSolida = volumeDaMalha(m.solidas);
    expect(vSolida).toBeCloseTo(vBloco - vFuro, 3);
  });

  it('vazio de revolução e de varredura também recortam o sólido e respeitam caixa distante', () => {
    const f = familiaBase([
      {
        id: 'bloco',
        nome: 'Bloco',
        papel: 'corpo',
        quadro: { origem: ['0', '0', '0'] },
        forma: { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: '400', altura: '400' }, comprimento: '300' },
      },
      {
        id: 'cuba_vazio',
        nome: 'Miolo revolução',
        papel: 'generico',
        vazio: true,
        quadro: { origem: ['0', '0', '225'] },
        forma: { tipo: 'revolucao', perfil: { tipo: 'retangulo', largura: '100', altura: '250' }, angulo: '360', segmentos: '24' },
      },
      {
        id: 'sulco_varredura',
        nome: 'Canaleta por varredura',
        papel: 'generico',
        vazio: true,
        quadro: { origem: ['0', '0', '0'] },
        forma: {
          tipo: 'varredura',
          perfil: { tipo: 'retangulo', largura: '40', altura: '40' },
          caminho: { pontos: [['-220', '-150', '50'], ['220', '-150', '50']] },
        },
      },
      {
        id: 'longe',
        nome: 'Vazio distante',
        papel: 'generico',
        vazio: true,
        quadro: { origem: ['2000', '2000', '0'] },
        forma: { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: '100', altura: '100' }, comprimento: '100' },
      },
    ]);
    const res = resolverFamilia(f);
    const m = malhaDosCorpos(res.corpos ?? []);
    expect(m.erros).toEqual([]);
    // Revolução centrada em v=[-125..125]+225 -> [100..350]mm (corta 0,20m do bloco 0..300mm) + canaleta 40×40×400mm.
    const vPoligono24 = 24 * 0.5 * 0.1 * 0.1 * Math.sin((2 * Math.PI) / 24) * 0.2;
    const vVarredura = 0.04 * 0.04 * 0.4;
    const esperado = 0.4 * 0.4 * 0.3 - vPoligono24 - vVarredura;
    expect(volumeDaMalha(m.solidas)).toBeCloseTo(esperado, 4);
  });

  it('corpo vazio recorta peça (tampo) em malhaDoComponente sem afetar famílias sem vazio', () => {
    const fam = familiaBase(
      [
        {
          id: 'recorte_cuba',
          nome: 'Recorte cuba',
          papel: 'generico',
          vazio: true,
          quadro: { origem: ['500', '300', '-10'] },
          forma: { tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: '400', altura: '300' }, comprimento: '100' },
        },
      ],
      [
        { id: 'tampo', nome: 'Tampo', papel: 'tampo', eixo: 'z', origem: ['0', '0', '0'], tamanho: ['1000', '600'], espessura: '30' },
      ],
    );
    const base = createEmptyProject('f2-tampo');
    const p = {
      ...base,
      levels: [makeLevel({ id: 'lv_0', name: 'Térreo', elevation: 0 })],
      componentFamilies: { [fam.id]: fam },
    };
    const comp: Component = {
      id: 'c_tampo', kind: 'component', familyId: fam.id, typeId: null, levelId: 'lv_0',
      order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '',
    };
    const m = malhaDoComponente(p, comp);
    expect(m.solidas.indices.length).toBeGreaterThan(0);
    expect(volumeDaMalha(m.solidas)).toBeCloseTo((1.0 * 0.6 - 0.4 * 0.3) * 0.03, 4);
  });
});
