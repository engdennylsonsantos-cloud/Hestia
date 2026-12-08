import { createEmptyProject, familiaDaBiblioteca, makeLevel, type Component, type Familia, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { cotaHorizontal, dnDoEletroduto, planejarCaixasDePassagem, tipoIdDoDn } from './eletrodutoFacil.ts';

/*
 * Eletroduto fácil (ficha M55): DN pelas pontas, cota da laje menos o desconto e caixas de passagem pelos limites das notas
 * (15000 mm de trecho reto, 3 curvas entre caixas).
 */

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_tomada_2p_t', 'fam_caixa_4x4'];
const FAMILIAS: Familia[] = IDS.map((id) => structuredClone(familiaDaBiblioteca(id)!));
const comp = (id: string, familyId: string): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id,
});

function projeto(extra: Partial<Project> = {}): Project {
  return {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    ...extra,
  };
}
const p0 = projeto();
const pt = (x: number, y: number) => ({ x, y });

describe('M55: DN do eletroduto', () => {
  it('entre dispositivo e caixa vale o DN leve; com o quadro, o alimentador', () => {
    expect(dnDoEletroduto(p0, comp('t', 'fam_tomada_2p_t'), comp('c', 'fam_caixa_4x4'))).toBe(20);
    expect(dnDoEletroduto(p0, comp('t', 'fam_tomada_2p_t'), comp('q', 'fam_quadro_distribuicao_eletrico'))).toBe(40);
    expect(dnDoEletroduto(p0, comp('q', 'fam_quadro_distribuicao_eletrico'), undefined)).toBe(40);
    expect(dnDoEletroduto(p0, undefined, undefined)).toBe(20);
  });

  it('as notas mandam nos dois DN', () => {
    const p = projeto({ notasProjeto: { 'dn.eletroduto.leve': { valor: 25 }, 'dn.eletroduto.alimentador': { valor: 50 } } });
    expect(dnDoEletroduto(p, comp('t', 'fam_tomada_2p_t'), comp('c', 'fam_caixa_4x4'))).toBe(25);
    expect(dnDoEletroduto(p, comp('t', 'fam_tomada_2p_t'), comp('q', 'fam_quadro_distribuicao_eletrico'))).toBe(50);
  });

  it('tipoIdDoDn segue a convenção dn20', () => {
    expect(tipoIdDoDn(20)).toBe('dn20');
  });
});

describe('M55: cota horizontal', () => {
  it('sem pavimento acima: piso + pé-direito padrão menos o desconto da laje', () => {
    const base = projeto();
    const p = { ...base, levels: [base.levels[0]!] }; // o projeto vazio já tem um pavimento acima
    const lv = p.levels[0]!;
    expect(cotaHorizontal(p, lv.id)).toBeCloseTo(lv.elevation + p.defaults.wallHeight - 0.1, 6);
  });

  it('com pavimento acima: a cota dele menos o desconto, que a nota muda', () => {
    const base = projeto();
    const p = { ...base, levels: [base.levels[0]!, makeLevel({ id: 'lv_1', name: 'Superior', elevation: 3.2 })] };
    expect(cotaHorizontal(p, p.levels[0]!.id)).toBeCloseTo(3.1, 6);
    const q = { ...p, notasProjeto: { 'eletroduto.descontoLaje': { valor: 150 } } };
    expect(cotaHorizontal(q, p.levels[0]!.id)).toBeCloseTo(3.05, 6);
  });

  it('nível inexistente lança', () => {
    expect(() => cotaHorizontal(p0, 'nada')).toThrow(/inexistente/);
  });
});

describe('M55: caixas de passagem', () => {
  it('trecho reto de 17 m: desligado só avisa; ligado põe 1 caixa no meio', () => {
    const trecho = { pontos: [pt(0, 0), pt(17, 0)] };
    const off = planejarCaixasDePassagem(p0, trecho);
    expect(off.caixas).toEqual([]);
    expect(off.avisos).toEqual([{ codigo: 'trecho_sem_caixa_longo', valor: 17000, limite: 15000 }]);
    const on = planejarCaixasDePassagem(p0, trecho, true);
    expect(on.avisos).toEqual([]);
    expect(on.caixas).toHaveLength(1);
    expect(on.caixas[0]).toMatchObject({ motivo: 'comprimento', distanciaMm: 8500 });
    expect(on.caixas[0]!.at.x).toBeCloseTo(8.5, 6);
  });

  it('trecho de 31 m pede 2 caixas por igual', () => {
    const on = planejarCaixasDePassagem(p0, { pontos: [pt(0, 0), pt(0, 31)] }, true);
    expect(on.caixas.map((c) => Math.round(c.distanciaMm))).toEqual([10333, 20667]);
  });

  it('trecho dentro do limite não cria nem avisa', () => {
    const t = { pontos: [pt(0, 0), pt(10, 0), pt(10, 5)] };
    expect(planejarCaixasDePassagem(p0, t, true)).toEqual({ caixas: [], avisos: [] });
    expect(planejarCaixasDePassagem(p0, t)).toEqual({ caixas: [], avisos: [] });
  });

  it('4 curvas: avisa desligado; ligado, a caixa entra no vértice da 4ª curva', () => {
    const zig = { pontos: [pt(0, 0), pt(1, 0), pt(1, 1), pt(2, 1), pt(2, 2), pt(3, 2)] };
    const off = planejarCaixasDePassagem(p0, zig);
    expect(off.avisos).toEqual([{ codigo: 'curvas_entre_caixas', valor: 4, limite: 3 }]);
    const on = planejarCaixasDePassagem(p0, zig, true);
    expect(on.caixas).toHaveLength(1);
    expect(on.caixas[0]).toMatchObject({ motivo: 'curvas', at: { x: 2, y: 2 } });
  });

  it('3 curvas ficam no limite e as notas mudam os limites', () => {
    const tres = { pontos: [pt(0, 0), pt(1, 0), pt(1, 1), pt(2, 1), pt(2, 2)] };
    expect(planejarCaixasDePassagem(p0, tres, true).caixas).toEqual([]);
    const p = projeto({ notasProjeto: { 'eletroduto.maxCurvasEntreCaixas': { valor: 2 }, 'eletroduto.maxTrechoSemCaixa': { valor: 500 } } });
    expect(planejarCaixasDePassagem(p, tres).avisos.map((a) => a.codigo)).toEqual(['trecho_sem_caixa_longo', 'curvas_entre_caixas']);
  });

  it('traçado vazio ou de um ponto não quebra', () => {
    expect(planejarCaixasDePassagem(p0, { pontos: [] })).toEqual({ caixas: [], avisos: [] });
    expect(planejarCaixasDePassagem(p0, { pontos: [pt(0, 0)] }, true)).toEqual({ caixas: [], avisos: [] });
  });
});
