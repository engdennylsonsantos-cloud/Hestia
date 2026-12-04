import { describe, expect, it } from 'vitest';
import type { SubelementoCortina } from '@hestia/model';
import { idEsquadriaCortina } from './cortinaEsquadrias.ts';
import {
  alvoDoPickDaMalha,
  contornoDoVaoNaPlanta,
  esquadriaNoPontoDaPlanta,
  esquadriasDentroDaCaixa,
  vaoDaEsquadria,
  vaosDasEsquadrias,
} from './cortinaEsquadriaPick.ts';
import { montarParedeSubelementos, type ContextoParede } from './cortinaSubelementos.ts';
import type { GradeCortina } from './kernelCortinaConsultas.ts';

/** Cortina de 6 m x 3 m com a grade 2 x 2 (colunas 0-3-6; fileiras 0-1,5-3), eixo em +x, base 0, sistema de 0,1 m. */
const grade: GradeCortina = {
  linhas: [
    { cortina: 1, eixo: 'u', indice: 1, origem: 0, flags: 0, pos: 3 },
    { cortina: 1, eixo: 'v', indice: 1, origem: 0, flags: 0, pos: 1.5 },
  ],
  celulas: [
    { cortina: 1, i: 0, j: 0, regiao: 0, painel: 1, flags: 0, s0: 0, s1: 3, z0: 0, z1: 1.5 },
    { cortina: 1, i: 0, j: 1, regiao: 1, painel: 1, flags: 0, s0: 0, s1: 3, z0: 1.5, z1: 3 },
    { cortina: 1, i: 1, j: 0, regiao: 2, painel: 1, flags: 0, s0: 3, s1: 6, z0: 0, z1: 1.5 },
    { cortina: 1, i: 1, j: 1, regiao: 3, painel: 1, flags: 0, s0: 3, s1: 6, z0: 1.5, z1: 3 },
  ],
  segmentos: [],
};
const base: ContextoParede = { wallId: 'ct1', a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, L: 6, H: 3, zBase: 0, profundidade: 0.1, extras: [] };

/** Porta na célula (0, 0) e uma janela na célula (0, 1), sobre ela. */
const empilhada = montarParedeSubelementos(grade, {
  ...base,
  esquadrias: [
    { i: 0, j: 0 },
    { i: 0, j: 1 },
  ],
});
/** Uma porta fundida: a região junta as células (0, 0) e (1, 0), com a canônica em (0, 0). */
const fundida = montarParedeSubelementos(grade, {
  ...base,
  esquadrias: [
    { i: 0, j: 0, canon: { i: 0, j: 0 } },
    { i: 1, j: 0, canon: { i: 0, j: 0 } },
  ],
});

describe('vãos das esquadrias da cortina', () => {
  it('um vão por esquadria, com o retângulo da célula', () => {
    const v = vaosDasEsquadrias(empilhada);
    expect(v.map((x) => [x.s0, x.s1, x.z0, x.z1])).toEqual([
      [0, 3, 0, 1.5],
      [0, 3, 1.5, 3],
    ]);
    expect(v.every((x) => x.sub.kind === 'opening')).toBe(true);
  });

  it('região fundida conta uma vez, com o retângulo de todas as células dela', () => {
    const v = vaosDasEsquadrias(fundida);
    expect(v).toHaveLength(1);
    expect([v[0]!.s0, v[0]!.s1, v[0]!.z0, v[0]!.z1]).toEqual([0, 6, 0, 1.5]);
  });

  it('parede sem esquadria não tem vão', () => {
    expect(vaosDasEsquadrias(montarParedeSubelementos(grade, base))).toEqual([]);
  });
});

describe('clique da planta sobre a esquadria da cortina', () => {
  it('dentro do vão escolhe a esquadria; na célula vizinha sem esquadria, nada', () => {
    expect(esquadriaNoPontoDaPlanta(empilhada, 1.5, 1.2, 0.06)?.kind).toBe('opening');
    expect(esquadriaNoPontoDaPlanta(empilhada, 4.5, 1.2, 0.06)).toBeNull();
  });

  it('perto da borda do vão fica o montante (a linha da grade), não a esquadria', () => {
    expect(esquadriaNoPontoDaPlanta(empilhada, 2.97, 1.2, 0.06)).toBeNull();
    expect(esquadriaNoPontoDaPlanta(empilhada, 0.03, 1.2, 0.06)).toBeNull();
    expect(esquadriaNoPontoDaPlanta(empilhada, 2.9, 1.2, 0.06)?.kind).toBe('opening');
  });

  it('esquadrias empilhadas: vence a que o plano de corte atravessa', () => {
    const baixa = esquadriaNoPontoDaPlanta(empilhada, 1.5, 1.2, 0.06);
    const alta = esquadriaNoPontoDaPlanta(empilhada, 1.5, 2.2, 0.06);
    expect(baixa).toEqual(vaosDasEsquadrias(empilhada)[0]!.sub);
    expect(alta).toEqual(vaosDasEsquadrias(empilhada)[1]!.sub);
  });

  it('em região fundida, qualquer ponto do vão inteiro escolhe a mesma esquadria', () => {
    const a = esquadriaNoPontoDaPlanta(fundida, 1, 1.2, 0.06);
    const b = esquadriaNoPontoDaPlanta(fundida, 5, 1.2, 0.06);
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
  });

  it('o contorno do realce é a faixa do vão na planta', () => {
    const v = vaoDaEsquadria(fundida, vaosDasEsquadrias(fundida)[0]!.sub)!;
    expect(contornoDoVaoNaPlanta(fundida, v)).toEqual([
      { x: 0, y: -0.05 },
      { x: 6, y: -0.05 },
      { x: 6, y: 0.05 },
      { x: 0, y: 0.05 },
    ]);
  });
});

describe('seleção por retângulo da planta', () => {
  const caixa = (minX: number, maxX: number) => ({ minX, minY: -1, maxX, maxY: 1 });
  it('a caixa que cobre a porta inteira a inclui; a que corta o vão, não', () => {
    expect(esquadriasDentroDaCaixa(fundida, caixa(-1, 7))).toHaveLength(1);
    expect(esquadriasDentroDaCaixa(fundida, caixa(-1, 5))).toHaveLength(0);
    expect(esquadriasDentroDaCaixa(empilhada, caixa(-1, 4))).toHaveLength(2);
    expect(esquadriasDentroDaCaixa(empilhada, caixa(3.5, 5))).toHaveLength(0);
  });
});

describe('pick do 3D: id da malha para o elemento', () => {
  const sub: SubelementoCortina = vaosDasEsquadrias(empilhada)[0]!.sub;
  it('id de esquadria virtual vira a parede com o subelemento da esquadria', () => {
    const id = idEsquadriaCortina('ct1', 0, 0);
    expect(alvoDoPickDaMalha(id, (x) => (x === id ? sub : null))).toEqual({ elementId: 'ct1', sub });
  });

  it('esquadria que já não existe: só a parede, sem subelemento', () => {
    expect(alvoDoPickDaMalha(idEsquadriaCortina('ct1', 4, 4), () => null)).toEqual({ elementId: 'ct1', sub: null });
  });

  it('id de elemento comum passa sem mudar e nem consulta a cortina', () => {
    let chamou = false;
    const r = alvoDoPickDaMalha('w1', () => {
      chamou = true;
      return sub;
    });
    expect(r).toEqual({ elementId: 'w1', sub: null });
    expect(chamou).toBe(false);
  });

  it('id de parede com barra no nome continua legível', () => {
    expect(alvoDoPickDaMalha(idEsquadriaCortina('a|b', 2, 3), () => null).elementId).toBe('a|b');
  });
});
