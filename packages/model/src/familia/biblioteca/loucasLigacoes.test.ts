import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Valor } from '../tipos.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import { validarFamilia } from '../validar.ts';
import { familiaDaBiblioteca } from './index.ts';

type V = readonly [number, number, number];

function ambiente(f: Familia, tipoId?: string): Env {
  const id = tipoId ?? f.tipoPadrao ?? f.tipos[0]?.id;
  const tipo = f.tipos.find((t) => t.id === id);
  const env: Record<string, Valor> = {};
  for (const p of f.parametros) env[p.id] = tipo?.valores[p.id] ?? p.padrao;
  for (let rodada = 0; rodada <= f.parametros.length; rodada++) {
    for (const p of f.parametros) {
      if (p.formula === undefined) continue;
      const r = tentar(p.formula, env);
      if (r.ok) env[p.id] = r.valor;
    }
  }
  return env;
}

function numero(src: string, env: Env): number {
  const r = tentar(src, env);
  if (!r.ok || typeof r.valor !== 'number') throw new Error(`fórmula não numérica: ${src}`);
  return r.valor;
}

function vetor(p: Ponto3, env: Env): V {
  const [x = NaN, y = NaN, z = NaN] = p.map((s) => numero(s, env));
  return [x, y, z];
}

function exigirFamilia(id: string): Familia {
  const f = familiaDaBiblioteca(id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
}

function exigirLigacao(f: Familia, id: string): Ligacao {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
}

describe('L1 — vasos sanitários: proporções reais, corpos e ligações', () => {
  for (const id of ['fam_vaso_sanitario', 'fam_bacia_caixa_acoplada'] as const) {
    const f = exigirFamilia(id);

    it(`${id}: valida sem erros e possui proporções reais (~37 cm L, ~65–70 cm P, assento ~40 cm)`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      const env = ambiente(f);
      expect(numero('L', env)).toBeGreaterThanOrEqual(350);
      expect(numero('L', env)).toBeLessThanOrEqual(410);
      expect(numero('P', env)).toBeGreaterThanOrEqual(650);
      expect(numero('P', env)).toBeLessThanOrEqual(700);
      expect(numero('hB', env)).toBeGreaterThanOrEqual(380);
      expect(numero('hB', env)).toBeLessThanOrEqual(420);
      expect(numero('A', env)).toBeGreaterThanOrEqual(730);
      expect(f.corpos?.some((c) => c.id === 'basePe')).toBe(true);
      expect(f.corpos?.some((c) => c.id === 'assentoAro')).toBe(true);
      expect(f.corpos?.some((c) => c.id === 'assentoTampa')).toBe(true);
      expect(f.corpos?.some((c) => c.id === 'caixaAcoplada')).toBe(true);
      expect(f.corpos?.some((c) => c.id === 'botao')).toBe(true);
    });

    it(`${id}: saída de esgoto no piso (z=0) para baixo a ~30 cm da parede (DN 100) e água fria na parede (y=P, +Y, DN 20)`, () => {
      for (const tipo of f.tipos) {
        const env = ambiente(f, tipo.id);
        const L = numero('L', env);
        const P = numero('P', env);

        const esg = exigirLigacao(f, 'esgoto');
        expect([esg.dominio, esg.sistema, esg.fluxo]).toEqual(['esgoto', 'Esgoto primário', 'saida']);
        expect(vetor(esg.posicao, env)).toEqual([L / 2, P - 300, 0]);
        expect(vetor(esg.direcao, env)).toEqual([0, 0, -1]);
        expect(numero(esg.diametro ?? '0', env)).toBe(100);

        const af = exigirLigacao(f, 'agua');
        expect([af.dominio, af.sistema, af.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);
        const pAf = vetor(af.posicao, env);
        expect(pAf[0]).toBeLessThan(L / 2);
        expect(pAf[1]).toBe(P);
        expect(pAf[2]).toBeGreaterThanOrEqual(180);
        expect(pAf[2]).toBeLessThanOrEqual(300);
        expect(vetor(af.direcao, env)).toEqual([0, 1, 0]);
        expect(numero(af.diametro ?? '0', env)).toBe(20);
      }
    });
  }
});

describe('L1 — conferência das demais louças hidráulicas (posição, direção e sistema)', () => {
  it('fam_lavatorio: esgoto na parede (+Y, DN 40) e água fria na parede (+Y, DN 20) abaixo da cuba', () => {
    const f = exigirFamilia('fam_lavatorio');
    expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
    const env = ambiente(f);
    const L = numero('L', env);
    const P = numero('P', env);
    const hInst = numero('hInst', env);

    const esg = exigirLigacao(f, 'esgoto');
    expect([esg.dominio, esg.sistema, esg.fluxo]).toEqual(['esgoto', 'Esgoto primário', 'saida']);
    expect(vetor(esg.posicao, env)).toEqual([L / 2, P, hInst - 300]);
    expect(vetor(esg.direcao, env)).toEqual([0, 1, 0]);
    expect(numero(esg.diametro ?? '0', env)).toBe(40);

    const af = exigirLigacao(f, 'agua');
    expect([af.dominio, af.sistema, af.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);
    expect(vetor(af.posicao, env)).toEqual([L / 2 - 100, P, hInst - 250]);
    expect(vetor(af.direcao, env)).toEqual([0, 1, 0]);
    expect(numero(af.diametro ?? '0', env)).toBe(20);
  });

  it('pia, tanque, chuveiros e mictório: todas as ligações na parede (y=P, +Y) com DN e sistema corretos', () => {
    const casos: ReadonlyArray<readonly [string, string, number, [number, number, number]]> = [
      ['fam_pia_cozinha', 'agua_fria', 20, [0, 1, 0]],
      ['fam_pia_cozinha', 'agua_quente', 22, [0, 1, 0]],
      ['fam_pia_cozinha', 'esgoto', 50, [0, 1, 0]],
      ['fam_tanque_lavar', 'agua_fria', 20, [0, 1, 0]],
      ['fam_tanque_lavar', 'esgoto', 40, [0, 1, 0]],
      ['fam_chuveiro_eletrico', 'agua_fria', 20, [0, 1, 0]],
      ['fam_chuveiro_misturador', 'agua_fria', 20, [0, 1, 0]],
      ['fam_chuveiro_misturador', 'agua_quente', 22, [0, 1, 0]],
      ['fam_mictorio', 'agua', 20, [0, 1, 0]],
      ['fam_mictorio', 'esgoto', 40, [0, 1, 0]],
    ];

    for (const [famId, ligId, dnEsperado, dirEsperada] of casos) {
      const f = exigirFamilia(famId);
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro'), famId).toEqual([]);
      const env = ambiente(f);
      const P = numero('P', env);
      const l = exigirLigacao(f, ligId);
      expect(typeof l.sistema === 'string' && l.sistema.length > 0, `${famId}.${ligId}`).toBe(true);
      expect(vetor(l.posicao, env)[1], `${famId}.${ligId}.y`).toBe(P);
      expect(vetor(l.direcao, env), `${famId}.${ligId}.dir`).toEqual(dirEsperada);
      expect(numero(l.diametro ?? '0', env), `${famId}.${ligId}.dn`).toBe(dnEsperado);
    }
  });
});
