import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import type { CorpoResolvido, PerfilResolvido } from './corposTipos.ts';
import { projetarCorposAlemDoPlano } from './cortarCorpos.ts';
import { projetarCorposPlanta } from './projecaoCorposPlanta.ts';

/**
 * Regressão de desempenho da fase 5 (P2): a silhueta de um corpo é calculada UMA vez por orientação e as instâncias só a deslocam.
 * Antes, cada instância refazia a união de todos os triângulos (um tê de esgoto: 8 mil; corte e elevação de um projeto com 750 peças levavam
 * de 100 s a 10 min). Os limites são razões contra o custo de UMA instância fria, não milissegundos absolutos (ver vitest.perf.config.ts).
 */
const IDENTIDADE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const M4 = (tx: number, ty: number, tz: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1];
const INSTANCIAS = 300;

function circulo(r: number, lados: number): PerfilResolvido {
  const externo: number[] = [];
  for (let i = 0; i < lados; i++) { const a = (2 * Math.PI * i) / lados; externo.push(r * Math.cos(a), r * Math.sin(a)); }
  return { externo, furos: [] };
}

/** Peça "pesada": um perfil de 400 lados extrudado (1600 triângulos), nova a cada chamada para começar sem cache. */
const pecaFria = (): CorpoResolvido[] => [{ id: 'c', nome: 'c', indice: 1, papel: 'generico', forma: { tipo: 'extrusao', perfil: circulo(0.05, 400), comprimento: 0.6 }, origem: [0, 0, 0], rotacao: IDENTIDADE, vazio: false, material: null, detalhe3d: null, vistas: null, grupo: null }];

function ms(f: () => void): number {
  const t = performance.now();
  f();
  return performance.now() - t;
}

const PLANO = { origem: [0, -1, 0] as [number, number, number], normal: [0, 1, 0] as [number, number, number] };

describe('silhueta dos corpos: instâncias iguais dividem o cálculo', () => {
  it('corte (além do plano): 300 instâncias deslocadas custam pouco mais que uma', () => {
    const uma = ms(() => projetarCorposAlemDoPlano(pecaFria(), PLANO, 5, M4(0, 0, 0)));
    const corpos = pecaFria();
    const todas = ms(() => { for (let i = 0; i < INSTANCIAS; i++) projetarCorposAlemDoPlano(corpos, PLANO, 5, M4(i * 0.3, 0, (i % 7) * 0.1)); });
    expect(todas).toBeLessThan(uma * 8 + 50);
  });

  it('planta (clique de seleção): 300 instâncias deslocadas custam pouco mais que uma', () => {
    const uma = ms(() => projetarCorposPlanta(pecaFria(), 'fine', M4(0, 0, 0)));
    const corpos = pecaFria();
    const todas = ms(() => { for (let i = 0; i < INSTANCIAS; i++) projetarCorposPlanta(corpos, 'fine', M4(i * 0.3, i * 0.1, 0)); });
    expect(todas).toBeLessThan(uma * 8 + 50);
  });
});
