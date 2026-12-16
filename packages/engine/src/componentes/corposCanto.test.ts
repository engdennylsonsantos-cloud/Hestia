import {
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
import { resolverPerfil } from './corposPerfil.ts';
import { resolverFamilia } from './resolver.ts';

const avaliarLiteral = (expr: string): number => Number(expr);

function familiaF3(corpoForma: NonNullable<Familia['corpos']>[number]['forma']): Familia {
  return {
    formato: FAMILIA_FORMATO,
    versao: FAMILIA_VERSAO,
    id: 'fam_f3_cantos',
    nome: 'Teste F3',
    categoria: 'equipamento',
    unidade: 'mm',
    hospedagem: 'nivel',
    origem: 'centro',
    parametros: [
      { id: 'L', nome: 'Largura', tipo: 'comprimento', escopo: 'instancia', padrao: 200 },
      { id: 'A', nome: 'Altura', tipo: 'comprimento', escopo: 'instancia', padrao: 200 },
      { id: 'P', nome: 'Profundidade', tipo: 'comprimento', escopo: 'instancia', padrao: 200 },
      { id: 'RC', nome: 'Raio canto', tipo: 'comprimento', escopo: 'tipo', padrao: 20 },
      { id: 'RE', nome: 'Raio aresta', tipo: 'comprimento', escopo: 'tipo', padrao: 15 },
    ],
    planos: [],
    pecas: [],
    aninhados: [],
    ferragens: [],
    tipos: [{ id: 'p', nome: 'Padrão', valores: { RC: 20, RE: 15 } }],
    corpos: [
      {
        id: 'c1',
        nome: 'Bloco chanfrado',
        papel: 'corpo',
        quadro: { origem: ['0', '0', '0'] },
        forma: corpoForma,
      },
    ],
  };
}

describe('F3 — arredondar e chanfrar cantos de perfil e arestas de extrusão', () => {
  it('chanfro nos cantos do retângulo reduz a área exatamente pelos 4 triângulos dos cantos', () => {
    const r = resolverPerfil({ tipo: 'retangulo', largura: '200', altura: '100', chanfroCanto: '20' }, avaliarLiteral);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.perfil.externo.length).toBe(16); // 8 pontos * 2 coords
    const fam = familiaF3({ tipo: 'extrusao', perfil: { tipo: 'retangulo', largura: '200', altura: '100', chanfroCanto: 'RC' }, comprimento: '100' });
    const res = resolverFamilia(fam);
    const vol = volumeDaMalha(malhaDosCorpos(res.corpos ?? []).solidas);
    const esperado = (0.2 * 0.1 - 4 * 0.5 * 0.02 * 0.02) * 0.1;
    expect(vol).toBeCloseTo(esperado, 5);
  });

  it('raio de canto funciona também em polígono côncavo (em L) e em perfil I', () => {
    const rPol = resolverPerfil({
      tipo: 'poligono',
      pontos: [['0', '0'], ['100', '0'], ['100', '30'], ['30', '30'], ['30', '100'], ['0', '100']],
      raioCanto: '8',
    }, avaliarLiteral);
    expect(rPol.ok).toBe(true);
    if (rPol.ok) expect(rPol.perfil.externo.length).toBeGreaterThan(24);

    const rI = resolverPerfil({
      tipo: 'perfilI', altura: '200', largura: '100', almaEsp: '10', mesaEsp: '16', chanfroCanto: '3',
    }, avaliarLiteral);
    expect(rI.ok).toBe(true);
    if (rI.ok) expect(rI.perfil.externo.length).toBeGreaterThan(24);
  });

  it('extrusão com chanfrarArestas e arredondarArestas gera malha fechada válida com redução de volume e ida-e-volta', () => {
    const fChanfro = familiaF3({
      tipo: 'extrusao',
      perfil: { tipo: 'retangulo', largura: '200', altura: '200', raioCanto: 'RC' },
      comprimento: '100',
      chanfrarArestas: '10',
    });
    expect(validarFamilia(fChanfro).filter((p) => p.nivel === 'erro')).toEqual([]);
    const resCh = resolverFamilia(fChanfro);
    const mCh = malhaDosCorpos(resCh.corpos ?? []);
    expect(mCh.erros).toEqual([]);
    const vCh = volumeDaMalha(mCh.solidas);
    expect(vCh).toBeGreaterThan(0);
    expect(vCh).toBeLessThan(0.2 * 0.2 * 0.1);

    const fArr = familiaF3({
      tipo: 'extrusao',
      perfil: { tipo: 'circulo', diametro: '200', segmentos: '32' },
      comprimento: '100',
      arredondarArestas: 'RE',
    });
    const resArr = resolverFamilia(fArr);
    const mArr = malhaDosCorpos(resArr.corpos ?? []);
    expect(mArr.erros).toEqual([]);
    const vArr = volumeDaMalha(mArr.solidas);
    expect(vArr).toBeGreaterThan(0);
    expect(vArr).toBeLessThan(Math.PI * 0.1 * 0.1 * 0.1);

    const imp = lerArquivo(serializar(exportarFamilias([fArr])));
    expect(imp.ignoradas).toEqual([]);
    expect(renomearParametro(fArr, 'RE', 'R_BORDA')).toBeNull();
    const forma = fArr.corpos![0]!.forma;
    expect(forma.tipo === 'extrusao' ? forma.arredondarArestas : null).toBe('R_BORDA');
  });
});
