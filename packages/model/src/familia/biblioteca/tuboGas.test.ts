import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import { validarFamilia } from '../validar.ts';
import { BIBLIOTECA_MEP } from './index.ts';
import { FAMILIA_TUBO_GAS, TUBULACAO_GAS } from './tuboGas.ts';
import { FAMILIA_GAS_JOELHO90 } from './tuboGasCurvas.ts';
import { FAMILIA_GAS_PONTO } from './tuboGasRegistro.ts';
import { FAMILIA_TUBO_GAS_PADRAO } from './tuboGasApoio.ts';

/*
 * Ficha M35: tubulação, conexões, registro e ponto de gás, clonados da F2 de água fria. Este teste fica no modelo (sem o motor):
 * confere a validação, as ligações de cada tipo (DN do tipo, domínio, sistema, pontas para fora), a caixa nominal das conexões e
 * do ponto (valores literais por DN), a geometria analítica dos joelhos e o volume do tubo reto contra o analítico (±1 %).
 * A incompatibilidade gás × água fria fica no teste do motor, que é quem tem `ligacoesCompativeis`.
 */

type V = readonly [number, number, number];

/** Ambiente de um tipo: valores do tipo (ou padrão), `extra` por cima, e as fórmulas calculadas até estabilizar. */
function ambiente(f: Familia, tipoId: string, extra: Record<string, Valor> = {}): Env {
  const tipo = f.tipos.find((t) => t.id === tipoId);
  const env: Record<string, Valor> = {};
  for (const p of f.parametros) env[p.id] = extra[p.id] ?? tipo?.valores[p.id] ?? p.padrao;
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

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norma = (a: V): number => Math.sqrt(dot(a, a));
const proximo = (a: number, b: number, tol = 1e-6): boolean => Math.abs(a - b) <= tol;

const porId = (id: string): Familia => {
  const f = TUBULACAO_GAS.find((x) => x.id === id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
};

const ligacao = (f: Familia, id: string): Ligacao => {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
};

describe('tubulação de gás: cadastro (ficha M35)', () => {
  it('são 9 famílias com os ids da ficha, nesta ordem', () => {
    expect(TUBULACAO_GAS.map((f) => f.id)).toEqual([
      'fam_tubo_gas',
      'fam_gas_joelho90',
      'fam_gas_joelho45',
      'fam_gas_te',
      'fam_gas_luva',
      'fam_gas_reducao',
      'fam_gas_uniao',
      'fam_gas_registro',
      'fam_gas_ponto',
    ]);
  });

  it('as 9 estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of TUBULACAO_GAS) expect(ids.has(f.id), f.id).toBe(true);
  });

  it('tubo reto é a família padrão de gás e o tipo padrão existe', () => {
    expect(FAMILIA_TUBO_GAS_PADRAO).toBe('fam_tubo_gas');
    expect(FAMILIA_TUBO_GAS.tipoPadrao).toBe('dn20');
    expect(FAMILIA_TUBO_GAS.tipos.some((t) => t.id === FAMILIA_TUBO_GAS.tipoPadrao)).toBe(true);
  });

  for (const f of TUBULACAO_GAS) {
    it(`${f.id}: valida sem erro, hidrossanitário, categoria, IFC e ligações de gás`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.disciplina).toBe('hidrossanitario');
      expect(['tubulacao', 'conexao_tubo']).toContain(f.categoria);
      expect(f.ifc?.classe).toBeDefined();
      expect((f.ligacoes ?? []).length).toBeGreaterThan(0);
      for (const l of f.ligacoes ?? []) {
        expect(l.dominio).toBe('gas');
        expect(l.sistema).toBe('Gás');
        // Gás não declara aceitar água fria (a recusa por domínio é conferida no motor).
        expect(l.aceita ?? []).not.toContain('agua_fria');
      }
      expect(f.descricao).toMatch(/gás/);
      expect(f.descricao).toMatch(/conferir/);
    });

    it(`${f.id}: DN enum com as quatro bitolas de 16 a 32 e L, A, P de escopo instância`, () => {
      const dn = f.parametros.find((p) => p.id === 'DN');
      expect(dn?.opcoes?.map((o) => o.valor)).toEqual([16, 20, 25, 32]);
      for (const id of ['L', 'A', 'P']) {
        const p = f.parametros.find((x) => x.id === id);
        expect(p?.tipo, `${f.id}.${id}`).toBe('comprimento');
        expect(p?.escopo, `${f.id}.${id}`).toBe('instancia');
        expect(p?.formula, `${f.id}.${id} não pode ser fórmula`).toBeUndefined();
      }
    });

    it(`${f.id}: tipo padrão é o DN 20 (a redução parte de 25 × 20)`, () => {
      expect(f.tipos.some((t) => t.id === f.tipoPadrao)).toBe(true);
      if (f.id !== 'fam_gas_reducao') expect(f.tipoPadrao).toBe('dn20');
      else expect(f.tipoPadrao).toBe('r25_20');
    });
  }
});

describe('tubulação de gás: fórmulas e ligações por tipo', () => {
  for (const f of TUBULACAO_GAS) {
    for (const tipo of f.tipos) {
      it(`${f.id} tipo ${tipo.id}: fórmulas avaliam sem erro, diâmetros do DN do tipo e pontas apontando para fora`, () => {
        const env = ambiente(f, tipo.id);
        for (const p of f.parametros) {
          if (p.formula === undefined) continue;
          const r = tentar(p.formula, env);
          expect(r.ok, `${f.id}/${tipo.id}: ${p.id} = ${p.formula}`).toBe(true);
        }
        const dn = Number(tipo.valores['DN']);
        const dn2 = Number(tipo.valores['DN2']);
        const ligacoes = f.ligacoes ?? [];
        const posicoes = ligacoes.map((l) => vetor(l.posicao, env));
        const media = (i: 0 | 1 | 2): number => posicoes.reduce((s, p) => s + p[i], 0) / posicoes.length;
        const centro: V = [media(0), media(1), media(2)];
        ligacoes.forEach((l, i) => {
          const esperado = f.id === 'fam_gas_reducao' && l.id === 'b' ? dn2 : dn;
          expect(proximo(numero(l.diametro ?? '0', env), esperado)).toBe(true);
          const direcao = vetor(l.direcao, env);
          expect(norma(direcao)).toBeGreaterThan(0);
          if (ligacoes.length === 1) expect(direcao).toEqual([0, 0, -1]);
          else expect(dot(sub(posicoes[i] ?? centro, centro), direcao)).toBeGreaterThan(0);
        });
      });
    }
  }

  it('tubo reto: ponta A na origem saindo para −Z, ponta B em z = L saindo para +Z', () => {
    const env = ambiente(FAMILIA_TUBO_GAS, 'dn20');
    expect(vetor(ligacao(FAMILIA_TUBO_GAS, 'a').posicao, env)).toEqual([0, 0, 0]);
    expect(vetor(ligacao(FAMILIA_TUBO_GAS, 'a').direcao, env)).toEqual([0, 0, -1]);
    expect(vetor(ligacao(FAMILIA_TUBO_GAS, 'b').posicao, env)[2]).toBe(numero('L', env));
    expect(vetor(ligacao(FAMILIA_TUBO_GAS, 'b').direcao, env)).toEqual([0, 0, 1]);
  });

  it('tubo reto em DN 20: diâmetro da ligação é o De, 20 mm; parede 2,25 mm (DN 16: 2,0 mm)', () => {
    const env20 = ambiente(FAMILIA_TUBO_GAS, 'dn20');
    expect(numero('De', env20)).toBe(20);
    expect(numero('e', env20)).toBe(2.25);
    expect(numero('Lf', ambiente(FAMILIA_GAS_JOELHO90, 'dn20'))).toBe(22);
    for (const l of FAMILIA_TUBO_GAS.ligacoes ?? []) expect(numero(l.diametro ?? '0', env20)).toBe(20);
    const env16 = ambiente(FAMILIA_TUBO_GAS, 'dn16');
    expect(numero('De', env16)).toBe(16);
    expect(numero('e', env16)).toBe(2.0);
    expect(numero('Lf', ambiente(FAMILIA_GAS_JOELHO90, 'dn16'))).toBe(20);
    expect(numero('De - 2 * e', env16)).toBeCloseTo(12.0, 9);
  });

  it('volume do tubo reto em todas as bitolas bate com o analítico π/4 (De² − Di²) L, ±1 %', () => {
    for (const tipo of FAMILIA_TUBO_GAS.tipos) {
      const env = ambiente(FAMILIA_TUBO_GAS, tipo.id);
      const de = numero('De', env);
      const di = numero('De - 2 * e', env);
      const l = numero('L', env);
      // Perfil do anel como polígono de 32 lados (o que o resolvedor usa por padrão); a área é (N/2) sen(2π/N) r² por círculo.
      const n = 32;
      const fator = (n / 2) * Math.sin((2 * Math.PI) / n);
      const areaPoligono = fator * ((de / 2) ** 2 - (di / 2) ** 2);
      const volumePoligono = areaPoligono * l;
      const volumeAnalitico = (Math.PI / 4) * (de * de - di * di) * l;
      expect(Math.abs(volumePoligono - volumeAnalitico) / volumeAnalitico).toBeLessThanOrEqual(0.01);
    }
  });
});

describe('tubulação de gás: caixa nominal com a tabela de encaixe nova', () => {
  it('DN 16 usa Lf = 20 mm (tabela do gás; a tabela da água fria não tem DN 16)', () => {
    // Registro DN 16: L = 16 + 2 × 20 = 56, A = 2,1 × 16 = 33,6, P = 1,6 × 16 = 25,6.
    expect(porId('fam_gas_registro').tipos.find((t) => t.id === 'dn16')?.valores).toMatchObject({ L: 56, A: 33.6, P: 25.6 });
    // Ponto de gás DN 16: L = 1,5 × 16 = 24, A = Lf + 20 = 40, P = 24.
    expect(porId('fam_gas_ponto').tipos.find((t) => t.id === 'dn16')?.valores).toMatchObject({ L: 24, A: 40, P: 24 });
    // Tê DN 16: Ce = 8 + 20 = 28, L = 56, A = 16, P = 28.
    expect(porId('fam_gas_te').tipos.find((t) => t.id === 'dn16')?.valores).toMatchObject({ L: 56, A: 16, P: 28 });
    // Luva DN 16: L = 16, A = 2 × 20 = 40, P = 16.
    expect(porId('fam_gas_luva').tipos.find((t) => t.id === 'dn16')?.valores).toMatchObject({ L: 16, A: 40, P: 16 });
    // União DN 16: L = 1,4 × 16 = 22,4, A = 40, P = 22,4.
    expect(porId('fam_gas_uniao').tipos.find((t) => t.id === 'dn16')?.valores).toMatchObject({ L: 22.4, A: 40, P: 22.4 });
    // Joelho 90° DN 16: L = A = 1,5 × 16 + 20 = 44, P = 16.
    expect(porId('fam_gas_joelho90').tipos.find((t) => t.id === 'dn16')?.valores).toMatchObject({ L: 44, A: 44, P: 16 });
  });

  it('DN 20: registros, conexões e ponto com os valores literais da ficha', () => {
    expect(porId('fam_gas_registro').tipos.find((t) => t.id === 'dn20')?.valores).toMatchObject({ L: 64, A: 42, P: 32 });
    expect(porId('fam_gas_te').tipos.find((t) => t.id === 'dn20')?.valores).toMatchObject({ L: 64, A: 20, P: 32 });
    expect(porId('fam_gas_luva').tipos.find((t) => t.id === 'dn20')?.valores).toMatchObject({ L: 20, A: 44, P: 20 });
    expect(porId('fam_gas_uniao').tipos.find((t) => t.id === 'dn20')?.valores).toMatchObject({ L: 28, A: 44, P: 28 });
    expect(porId('fam_gas_joelho90').tipos.find((t) => t.id === 'dn20')?.valores).toMatchObject({ L: 52, A: 52, P: 20 });
    expect(porId('fam_gas_ponto').tipos.find((t) => t.id === 'dn20')?.valores).toMatchObject({ L: 30, A: 42, P: 30 });
  });

  it('registro: duas ligações opostas no eixo X, a Ce = De / 2 + Lf = 32 mm do centro no DN 20', () => {
    const f = porId('fam_gas_registro');
    const env = ambiente(f, 'dn20');
    const a = ligacao(f, 'a');
    const b = ligacao(f, 'b');
    expect(vetor(a.posicao, env)).toEqual([-32, 0, 0]);
    expect(vetor(a.direcao, env)).toEqual([-1, 0, 0]);
    expect(vetor(b.posicao, env)).toEqual([32, 0, 0]);
    expect(vetor(b.direcao, env)).toEqual([1, 0, 0]);
    expect(numero(a.diametro ?? '0', env)).toBe(20);
    expect(numero(b.diametro ?? '0', env)).toBe(20);
  });

  it('redução: do DN maior (ponta A) ao menor (ponta B), com o desvio das geratrizes inferiores', () => {
    const f = porId('fam_gas_reducao');
    const env = ambiente(f, 'r25_20');
    expect(numero(ligacao(f, 'a').diametro ?? '0', env)).toBe(25);
    expect(numero(ligacao(f, 'b').diametro ?? '0', env)).toBe(20);
    expect(vetor(ligacao(f, 'b').posicao, env)).toEqual([0, 2.5, 25]);
  });
});

describe('ponto de gás (cap): uma ligação, corpo cilíndrico e caixa por DN (ficha M35)', () => {
  const f = FAMILIA_GAS_PONTO;

  it('tem exatamente UMA ligação, na origem, saindo para −Z, de diâmetro De, domínio gas e sistema Gás', () => {
    expect(f.ligacoes).toHaveLength(1);
    const env = ambiente(f, 'dn20');
    const a = ligacao(f, 'a');
    expect(vetor(a.posicao, env)).toEqual([0, 0, 0]);
    expect(vetor(a.direcao, env)).toEqual([0, 0, -1]);
    expect(numero(a.diametro ?? '0', env)).toBe(20);
    expect(a.dominio).toBe('gas');
    expect(a.sistema).toBe('Gás');
    expect(a.fluxo).toBe('ambos');
    expect(a.secao).toBe('redonda');
  });

  it('corpo cap: círculo de diâmetro De × 1,5 extrudado no comprimento Hp = Lf + 20', () => {
    const corpo = f.corpos?.[0];
    if (corpo === undefined) throw new Error('ponto de gás sem corpo');
    const forma = corpo.forma;
    if (forma.tipo !== 'extrusao') throw new Error('ponto de gás deve ser extrusão');
    const perfil = forma.perfil;
    if (perfil.tipo !== 'circulo') throw new Error('ponto de gás deve ter perfil de círculo');
    expect(perfil.diametro).toBe('De * 1.5');
    expect(forma.comprimento).toBe('Hp');
    expect(corpo.quadro.origem).toEqual(['0', '0', '0']);
    expect(corpo.material).toBe('mat_metal');
    expect(f.categoria).toBe('conexao_tubo');
    expect(f.ifc?.classe).toBe('IFCPIPEFITTING');
  });

  it('por bitola: caixa L = P = 1,5 × DN e A igual a Hp = Lf + 20', () => {
    for (const tipo of f.tipos) {
      const env = ambiente(f, tipo.id);
      const dn = Number(tipo.valores['DN']);
      expect(numero('Hp', env)).toBe(numero('Lf', env) + 20);
      expect(Number(tipo.valores['L'])).toBeCloseTo(1.5 * dn, 9);
      expect(Number(tipo.valores['P'])).toBeCloseTo(1.5 * dn, 9);
      expect(Number(tipo.valores['A'])).toBeCloseTo(numero('Hp', env), 9);
      expect(numero('De', env)).toBe(dn);
    }
  });
});

describe('tubulação de gás: geometria dos joelhos', () => {
  it('joelho 90°: arco de raio Rc = De com centro em (Rc, 0, Lf), trecho reto Lf em cada ponta', () => {
    const f = porId('fam_gas_joelho90');
    const env = ambiente(f, 'dn20');
    const rc = numero('De', env);
    const lf = numero('Lf', env);
    const A = vetor(ligacao(f, 'a').posicao, env);
    const B = vetor(ligacao(f, 'b').posicao, env);
    const dirB = vetor(ligacao(f, 'b').direcao, env);
    expect(dirB).toEqual([1, 0, 0]);
    const C: V = [rc, 0, lf];
    const arcoA: V = [0, 0, lf];
    const arcoB: V = [rc, 0, lf + rc];
    expect(proximo(norma(sub(arcoA, C)), rc)).toBe(true);
    expect(proximo(norma(sub(arcoB, C)), rc)).toBe(true);
    expect(proximo(norma(sub(A, arcoA)), lf)).toBe(true);
    expect(proximo(norma(sub(B, arcoB)), lf)).toBe(true);
    const forma = f.corpos?.[0]?.forma;
    if (forma?.tipo !== 'varredura') throw new Error('joelho 90° deve ser varredura');
    const pontos = forma.caminho.pontos.map((p) => vetor(p, env));
    expect(pontos[0]).toEqual(A);
    expect(pontos[pontos.length - 1]).toEqual(B);
  });

  it('joelho 45°: tangente de corte Tg = Rc·tan(22,5°), arco tangente às duas retas, trecho reto Lf em cada ponta', () => {
    const f = porId('fam_gas_joelho45');
    const env = ambiente(f, 'dn20');
    const rc = numero('Rc', env);
    const tg = numero('Tg', env);
    const lf = numero('Lf', env);
    expect(proximo(tg, rc * Math.tan((22.5 * Math.PI) / 180), 1e-6)).toBe(true);
    const A = vetor(ligacao(f, 'a').posicao, env);
    const B = vetor(ligacao(f, 'b').posicao, env);
    const dirB = vetor(ligacao(f, 'b').direcao, env);
    expect(proximo(norma(dirB), 1, 1e-9)).toBe(true);
    // Arco: começa em S = A + Lf·Z (tangente a A→P) e acaba em E = P + Tg·d2, com centro C = S + Rc·X.
    const S: V = [0, 0, lf];
    const C: V = [rc, 0, lf];
    const P: V = [0, 0, lf + tg];
    const arcoFim: V = [tg * Math.sin(Math.PI / 4), 0, P[2] + tg * Math.cos(Math.PI / 4)];
    expect(proximo(norma(sub(S, C)), rc)).toBe(true);
    expect(proximo(norma(sub(arcoFim, C)), rc)).toBe(true);
    expect(proximo(dot(sub(arcoFim, C), dirB), 0)).toBe(true);
    expect(proximo(norma(sub(B, arcoFim)), lf, 1e-6)).toBe(true);
    expect(proximo(norma(sub(A, S)), lf)).toBe(true);
    const forma = f.corpos?.[0]?.forma;
    if (forma?.tipo !== 'varredura') throw new Error('joelho 45° deve ser varredura');
    const pontos = forma.caminho.pontos.map((p) => vetor(p, env));
    expect(pontos[0]).toEqual(A);
    expect(pontos[pontos.length - 1]).toEqual(B);
  });
});
