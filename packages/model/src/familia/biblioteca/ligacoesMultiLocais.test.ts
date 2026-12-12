import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Valor } from '../tipos.ts';
import { familiaDaBiblioteca } from './index.ts';

function envDe(familiaId: string, tipoId?: string): Env {
  const f = familiaDaBiblioteca(familiaId);
  if (!f) throw new Error(`Família ${familiaId} não encontrada`);
  const env: Record<string, Valor> = {};
  const t = tipoId ? f.tipos.find((x) => x.id === tipoId) : f.tipos.find((x) => x.id === f.tipoPadrao);
  for (const p of f.parametros) {
    if (p.formula !== undefined) continue;
    env[p.id] = t?.valores[p.id] ?? p.padrao;
  }
  for (const p of f.parametros) {
    if (p.formula === undefined) continue;
    const r = tentar(p.formula, env);
    if (r.ok && (typeof r.valor === 'number' || typeof r.valor === 'string' || typeof r.valor === 'boolean')) {
      env[p.id] = r.valor;
    }
  }
  return env;
}

function num(expr: string, env: Env, ctx: string): number {
  const r = tentar(expr, env);
  if (!r.ok || typeof r.valor !== 'number') throw new Error(`${ctx}: ${expr}`);
  return r.valor;
}

function pos(fId: string, ligId: string, env: Env): [number, number, number] {
  const f = familiaDaBiblioteca(fId)!;
  const lig = f.ligacoes?.find((l) => l.id === ligId);
  if (!lig) throw new Error(`Ligação ${fId}/${ligId} ausente`);
  return lig.posicao.map((e) => num(e, env, `${fId}/${ligId}`)) as [number, number, number];
}

function dir(fId: string, ligId: string, env: Env): [number, number, number] {
  const f = familiaDaBiblioteca(fId)!;
  const lig = f.ligacoes?.find((l) => l.id === ligId);
  if (!lig) throw new Error(`Ligação ${fId}/${ligId} ausente`);
  return lig.direcao.map((e) => num(e, env, `${fId}/${ligId}`)) as [number, number, number];
}

function dn(fId: string, ligId: string, env: Env): number {
  const f = familiaDaBiblioteca(fId)!;
  const lig = f.ligacoes?.find((l) => l.id === ligId);
  if (!lig?.diametro) throw new Error(`Diametro ${fId}/${ligId} ausente`);
  return num(lig.diametro, env, `${fId}/${ligId} DN`);
}

describe('L2 — múltiplos pontos de ligação em reservatório, caixas e ralos', () => {
  it('caixa d’água mantém os IDs originais e oferece entrada no topo/esquerda, saídas no fundo/frente/traseira e limpeza no fundo', () => {
    const f = familiaDaBiblioteca('fam_caixa_dagua')!;
    const env = envDe('fam_caixa_dagua', 'cx1000');
    const H = Number(env['H']);
    const L = Number(env['L']);
    const P = Number(env['P']);

    // IDs herdados preservados
    expect(pos('fam_caixa_dagua', 'entrada', env)).toEqual([L, P / 2 + 250, H - 120]);
    expect(pos('fam_caixa_dagua', 'saida', env)).toEqual([L, P / 2 - 250, 120]);

    // Novos pontos
    expect(pos('fam_caixa_dagua', 'entrada_topo', env)).toEqual([L / 2, P * 0.8, H]);
    expect(dir('fam_caixa_dagua', 'entrada_topo', env)).toEqual([0, 0, 1]);
    expect(dn('fam_caixa_dagua', 'entrada_topo', env)).toBe(25);

    expect(pos('fam_caixa_dagua', 'entrada_esq', env)).toEqual([0, P / 2, H - 120]);
    expect(dir('fam_caixa_dagua', 'entrada_esq', env)).toEqual([-1, 0, 0]);

    expect(pos('fam_caixa_dagua', 'saida_fundo', env)).toEqual([L / 2, P / 2, 0]);
    expect(dir('fam_caixa_dagua', 'saida_fundo', env)).toEqual([0, 0, -1]);
    expect(dn('fam_caixa_dagua', 'saida_fundo', env)).toBe(50);

    expect(pos('fam_caixa_dagua', 'saida_frente', env)).toEqual([L / 2, 0, 120]);
    expect(dir('fam_caixa_dagua', 'saida_frente', env)).toEqual([0, -1, 0]);
    expect(dn('fam_caixa_dagua', 'saida_frente', env)).toBe(32);

    expect(pos('fam_caixa_dagua', 'saida_tras', env)).toEqual([L / 2, P, 120]);
    expect(dir('fam_caixa_dagua', 'saida_tras', env)).toEqual([0, 1, 0]);

    expect(pos('fam_caixa_dagua', 'limpeza_fundo', env)).toEqual([L * 0.35, P / 2, 0]);
    expect(dir('fam_caixa_dagua', 'limpeza_fundo', env)).toEqual([0, 0, -1]);
    expect(dn('fam_caixa_dagua', 'limpeza_fundo', env)).toBe(50);

    for (const l of f.ligacoes ?? []) {
      expect(l.nome.length).toBeGreaterThan(2);
      expect(typeof l.sistema).toBe('string');
    }
  });

  it('caixas de inspeção, gordura e sifonada oferecem entradas e saídas nas faces úteis e preservam entrada/saida', () => {
    for (const id of [
      'fam_caixa_inspecao_quadrada',
      'fam_caixa_inspecao_circular',
      'fam_caixa_gordura_simples',
      'fam_caixa_gordura_dupla',
      'fam_caixa_sifonada',
    ]) {
      const f = familiaDaBiblioteca(id)!;
      const ids = (f.ligacoes ?? []).map((l) => l.id);
      expect(ids).toEqual(['entrada', 'saida', 'entrada_frente', 'entrada_tras', 'saida_frente', 'saida_tras']);
      const env = envDe(id);
      expect(dir(id, 'entrada_frente', env)).toEqual([0, -1, 0]);
      expect(dir(id, 'entrada_tras', env)).toEqual([0, 1, 0]);
      expect(dir(id, 'saida_frente', env)).toEqual([0, -1, 0]);
      expect(dir(id, 'saida_tras', env)).toEqual([0, 1, 0]);
    }
  });

  it('ralo seco, ralo sifonado e ralo simples têm saída inferior e entradas laterais DN 40', () => {
    const envSeco = envDe('fam_ralo_seco', 'dn50');
    expect(dir('fam_ralo_seco', 'saida', envSeco)).toEqual([0, 0, -1]);
    expect(dn('fam_ralo_seco', 'saida', envSeco)).toBe(50);
    for (const id of ['entrada_esq', 'entrada_dir', 'entrada_frente', 'entrada_tras']) {
      expect(dn('fam_ralo_seco', id, envSeco)).toBe(40);
    }

    const envSif = envDe('fam_ralo_sifonado', 'dn50');
    expect(dir('fam_ralo_sifonado', 'saida', envSif)).toEqual([1, 0, 0]);
    expect(dir('fam_ralo_sifonado', 'saida_fundo', envSif)).toEqual([0, 0, -1]);
    expect(dn('fam_ralo_sifonado', 'saida_fundo', envSif)).toBe(50);
    for (const id of ['entrada_esq', 'entrada_frente', 'entrada_tras']) {
      expect(dn('fam_ralo_sifonado', id, envSif)).toBe(40);
    }

    const envRalo = envDe('fam_ralo', 'ralo100');
    expect(dir('fam_ralo', 'esgoto', envRalo)).toEqual([0, 0, -1]);
    expect(dn('fam_ralo', 'esgoto', envRalo)).toBe(50);
    for (const id of ['entrada_esq', 'entrada_dir', 'entrada_frente', 'entrada_tras']) {
      expect(dn('fam_ralo', id, envRalo)).toBe(40);
    }
  });

  it('caixa de passagem elétrica mantém a-d e inclui entrada de fundo (e)', () => {
    const f = familiaDaBiblioteca('fam_caixa_passagem')!;
    expect((f.ligacoes ?? []).map((l) => l.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const env = envDe('fam_caixa_passagem');
    expect(dir('fam_caixa_passagem', 'e', env)).toEqual([0, 1, 0]);
  });
});
