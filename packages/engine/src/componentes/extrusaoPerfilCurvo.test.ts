import { FAMILIAS_NOVAS, type Perfil } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { cortarCorpos, projetarCorposElevacao } from './cortarCorpos.ts';
import { malhaDosCorpos } from './corposMalha.ts';
import { resolverPerfil } from './corposPerfil.ts';
import type { CorpoResolvido } from './corposTipos.ts';
import { volumeDaMalha } from './malha.ts';
import { projetarCorposPlanta } from './projecaoCorposPlanta.ts';
import { resolverFamilia } from './resolver.ts';

/*
 * Extrusão de perfis côncavos e de curvas amostradas em muitos pontos: o perfil resolvido, a malha 3D, a silhueta
 * (planta/elevação) e o corte têm de conservar a concavidade e todos os pontos, sem virar uma cunha ou um casco.
 */

const mm = (expr: string): number => Number(expr);
const IDENTIDADE = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function corpoDe(perfil: Perfil, comprimento: number): CorpoResolvido[] {
  const r = resolverPerfil(perfil, mm);
  if (!r.ok) throw new Error(r.erro);
  return [
    {
      id: 'c',
      nome: 'c',
      indice: 1,
      papel: 'generico',
      forma: { tipo: 'extrusao', perfil: r.perfil, comprimento },
      origem: [0, 0, 0],
      rotacao: IDENTIDADE,
      vazio: false,
      material: null,
      detalhe3d: null,
      vistas: null,
      grupo: null,
    },
  ];
}

/** Área de um contorno achatado `[u0, v0, …]` pela fórmula de shoelace (independente do código testado). */
function areaDoContorno(plano: number[]): number {
  let soma = 0;
  const n = plano.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    soma += plano[2 * i]! * plano[2 * j + 1]! - plano[2 * j]! * plano[2 * i + 1]!;
  }
  return Math.abs(soma / 2);
}

function areaDasSilhuetas(contornos: number[][]): number[] {
  return contornos.map(areaDoContorno);
}

describe('extrusão de perfil curvo: perfis côncavos em U e L', () => {
  it('perfil U (h 200, b 100, tw 6, tf 10): volume 3,08e-3 m³, planta 3,08e-3 m² e elevações 0,1 / 0,2 m²', () => {
    const corpo = corpoDe({ tipo: 'perfilU', altura: '200', largura: '100', almaEsp: '6', mesaEsp: '10' }, 1);
    const malha = malhaDosCorpos(corpo);
    expect(malha.erros).toEqual([]);
    expect(volumeDaMalha(malha.solidas)).toBeCloseTo(0.00308, 9);

    const planta = projetarCorposPlanta(corpo, 'fine');
    expect(planta).toHaveLength(1);
    expect(areaDasSilhuetas(planta)[0]).toBeCloseTo(0.00308, 6);

    expect(areaDasSilhuetas(projetarCorposElevacao(corpo, 'y'))[0]).toBeCloseTo(0.1, 6);
    expect(areaDasSilhuetas(projetarCorposElevacao(corpo, 'x'))[0]).toBeCloseTo(0.2, 6);
  });

  it('perfil L (abaA 100, abaB 50, esp 5): volume 7,25e-4 m³, planta 7,25e-4 m² e elevações 0,05 / 0,1 m²', () => {
    const corpo = corpoDe({ tipo: 'perfilL', abaA: '100', abaB: '50', esp: '5' }, 1);
    const malha = malhaDosCorpos(corpo);
    expect(malha.erros).toEqual([]);
    expect(volumeDaMalha(malha.solidas)).toBeCloseTo(0.000725, 9);

    const planta = projetarCorposPlanta(corpo, 'fine');
    expect(planta).toHaveLength(1);
    expect(areaDasSilhuetas(planta)[0]).toBeCloseTo(0.000725, 6);

    expect(areaDasSilhuetas(projetarCorposElevacao(corpo, 'y'))[0]).toBeCloseTo(0.05, 6);
    expect(areaDasSilhuetas(projetarCorposElevacao(corpo, 'x'))[0]).toBeCloseTo(0.1, 6);
  });

  it('curva côncava amostrada em 30 pontos: 32 vértices no perfil, volume 0,037104117258 m³, planta 0,018552058629 m² e elevações 0,6 / 0,2 m²', () => {
    const curva: Array<[string, string]> = Array.from({ length: 30 }, (_, i) => {
      const x = 300 - (300 * i) / 29;
      const y = 100 - 60 * Math.sin((Math.PI * i) / 29);
      return [x.toFixed(6), y.toFixed(6)];
    });
    // Base 300 × 100 mm com um rebaixo curvo de 60 mm no topo, amostrado em 30 pontos (32 vértices com os dois pés).
    const perfil: Perfil = { tipo: 'poligono', pontos: [['0', '0'], ['300', '0'], ...curva] };
    expect(perfil.pontos).toHaveLength(32);

    const corpo = corpoDe(perfil, 2);
    const malha = malhaDosCorpos(corpo);
    expect(malha.erros).toEqual([]);
    expect(volumeDaMalha(malha.solidas)).toBeCloseTo(0.037104117258, 9);

    // Nenhum ponto intermediário da curva foi descartado: a malha tem os 32 vértices do perfil e o fundo do rebaixo (~40 mm).
    const vertices = new Set<string>();
    let temFundoDoRecorte = false;
    for (let i = 0; i < malha.solidas.positions.length; i += 3) {
      const x = malha.solidas.positions[i]!;
      const y = malha.solidas.positions[i + 1]!;
      vertices.add(`${Math.round(x * 1e6)},${Math.round(y * 1e6)}`);
      if (x > 0.1 && x < 0.2 && y > 0.03 && y < 0.05) temFundoDoRecorte = true;
    }
    expect(vertices.size).toBe(32);
    expect(temFundoDoRecorte).toBe(true);

    const planta = projetarCorposPlanta(corpo, 'fine');
    expect(planta).toHaveLength(1);
    expect(areaDasSilhuetas(planta)[0]).toBeCloseTo(0.018552058629, 6);

    expect(areaDasSilhuetas(projetarCorposElevacao(corpo, 'y'))[0]).toBeCloseTo(0.6, 6);
    expect(areaDasSilhuetas(projetarCorposElevacao(corpo, 'x'))[0]).toBeCloseTo(0.2, 6);
  });
});

describe("espreguiçadeira de prainha: assento côncavo na malha", () => {
  it('perfil, malha 3D, elevação lateral e corte preservam o assento côncavo de ~70 mm', () => {
    const familia = FAMILIAS_NOVAS.find((f) => f.id === 'fam_espreguicadeira_prainha');
    expect(familia).toBeDefined();
    const res = resolverFamilia(familia!);
    expect(res.erros).toEqual([]);
    const corpos = res.corpos ?? [];
    const corpo = corpos.find((c) => c.id === 'corpo');
    expect(corpo?.forma.tipo).toBe('extrusao');
    if (!corpo || corpo.forma.tipo !== 'extrusao') return;

    // Malha 3D: no meio do assento (y entre 350 e 550 mm), o topo fica abaixo de 105 mm; na cunha reta seria ~157 mm.
    const malha = malhaDosCorpos([corpo]);
    expect(malha.erros).toEqual([]);
    const zsAssento3d: number[] = [];
    for (let i = 0; i + 2 < malha.solidas.positions.length; i += 3) {
      const y = malha.solidas.positions[i + 1]!;
      if (y >= 0.35 && y <= 0.55) zsAssento3d.push(malha.solidas.positions[i + 2]!);
    }
    expect(zsAssento3d.length).toBeGreaterThan(0);
    expect(Math.max(...zsAssento3d)).toBeGreaterThan(0.08);
    expect(Math.max(...zsAssento3d)).toBeLessThan(0.105);

    // Elevação lateral (plano yz): o contorno externo do assento acompanha a concavidade, não a reta de A a zEixo.
    const elevacao = projetarCorposElevacao(corpos, 'x');
    expect(elevacao).toHaveLength(1);
    const pontosElev: Array<[number, number]> = [];
    const elev = elevacao[0]!;
    for (let i = 0; i + 1 < elev.length; i += 2) pontosElev.push([elev[i]!, elev[i + 1]!]);
    const assentoElev = pontosElev.filter(([y]) => y >= 0.25 && y <= 0.6);
    expect(assentoElev.length).toBeGreaterThan(0);
    expect(Math.max(...assentoElev.map(([, z]) => z))).toBeLessThan(0.105);
    expect(Math.max(...assentoElev.map(([, z]) => z))).toBeGreaterThan(0.08);

    // Profundidade do côncavo em relação à corda do assento (A = 0,11 m em y = 0; zEixo = 0,23 m em y = vEixo = P − lEncosto·cos 38°).
    const vEixo = (1.8 - 0.46 * 1.8 * Math.cos((38 * Math.PI) / 180));
    const zCorda = (y: number): number => 0.11 + ((0.23 - 0.11) * y) / vEixo;
    const afundamento = Math.max(...assentoElev.map(([y, z]) => zCorda(y) - z));
    expect(afundamento).toBeGreaterThan(0.06);
    expect(afundamento).toBeLessThan(0.075);

    // Corte transversal no meio da largura: a seção do corpo tem o mesmo assento côncavo.
    const corte = cortarCorpos(corpos, { origem: [0.325, 0, 0], normal: [1, 0, 0] });
    const indiceCorpo = corpos.indexOf(corpo);
    const lacos = corte.cortado[indiceCorpo] ?? [];
    expect(lacos.length).toBeGreaterThan(0);
    const zsCorte: number[] = [];
    for (const laco of lacos) {
      for (let i = 0; i + 2 < laco.length; i += 3) {
        const y = laco[i + 1]!;
        if (y >= 0.35 && y <= 0.55) zsCorte.push(laco[i + 2]!);
      }
    }
    expect(zsCorte.length).toBeGreaterThan(0);
    expect(Math.max(...zsCorte)).toBeLessThan(0.105);
  });
});
