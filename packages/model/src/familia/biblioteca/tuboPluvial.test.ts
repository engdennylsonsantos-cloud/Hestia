import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import { validarFamilia } from '../validar.ts';
import { BIBLIOTECA_MEP } from './index.ts';
import { FAMILIA_TUBO_PLUVIAL, TUBULACAO_PLUVIAL } from './tuboPluvial.ts';
import { FAMILIA_TUBO_PLUVIAL_PADRAO, TABELA_DE, TABELA_ENCAIXE, TABELA_ESPESSURA } from './tuboPluvialApoio.ts';

/*
 * Ficha M33: tubulação de águas pluviais, com a caixa de areia e o ralo derivados das caixas hidrossanitárias. Este teste fica no
 * modelo (sem o motor): confere a validação, as ligações de cada tipo (DN do tipo, domínio pluvial, pontas para fora), a geometria
 * analítica das curvas (arco de raio Rc, tangentes certas nas pontas) e as duas famílias extras.
 */

type V = readonly [number, number, number];

/** As 8 famílias clonadas da tubulação (as duas últimas são a caixa de areia e o ralo). */
const CLONADAS = TUBULACAO_PLUVIAL.slice(0, 8);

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

/** Valor da tabela de apoio por DN (a referência vem da tabela, não é digitada no teste). */
const daTabela = (tabela: ReadonlyArray<readonly [number, number]>, dn: number): number => {
  const v = tabela.find(([d]) => d === dn)?.[1];
  if (v === undefined) throw new Error(`DN ${dn} não está na tabela`);
  return v;
};

const porId = (id: string): Familia => {
  const f = TUBULACAO_PLUVIAL.find((x) => x.id === id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
};

const ligacao = (f: Familia, id: string): Ligacao => {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
};

describe('águas pluviais: cadastro (ficha M33)', () => {
  it('são 10 famílias com os ids da ficha, nesta ordem', () => {
    expect(TUBULACAO_PLUVIAL.map((f) => f.id)).toEqual([
      'fam_tubo_pluvial',
      'fam_pluvial_curva90',
      'fam_pluvial_curva45',
      'fam_pluvial_te',
      'fam_pluvial_juncao45',
      'fam_pluvial_luva',
      'fam_pluvial_reducao',
      'fam_pluvial_tampao',
      'fam_pluvial_caixa_areia',
      'fam_pluvial_ralo',
    ]);
  });

  it('as 10 estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of TUBULACAO_PLUVIAL) expect(ids.has(f.id), f.id).toBe(true);
  });

  it('tubo reto é a família padrão do domínio pluvial e o tipo padrão existe', () => {
    expect(FAMILIA_TUBO_PLUVIAL_PADRAO).toBe('fam_tubo_pluvial');
    expect(FAMILIA_TUBO_PLUVIAL.tipos.some((t) => t.id === FAMILIA_TUBO_PLUVIAL.tipoPadrao)).toBe(true);
  });

  for (const f of TUBULACAO_PLUVIAL) {
    it(`${f.id}: valida sem erro, hidrossanitário, categoria e IFC preenchidos`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.disciplina).toBe('hidrossanitario');
      expect(['tubulacao', 'conexao_tubo', 'reservatorio']).toContain(f.categoria);
      expect(f.ifc?.classe).toBeDefined();
      expect((f.ligacoes ?? []).length).toBeGreaterThan(0);
    });
  }

  for (const f of CLONADAS) {
    it(`${f.id}: DN enum com as bitolas pluviais de 50 a 150`, () => {
      const dn = f.parametros.find((p) => p.id === 'DN');
      expect(dn?.opcoes?.map((o) => o.valor)).toEqual([50, 75, 100, 150]);
    });
  }
});

describe('águas pluviais: ligações por tipo', () => {
  for (const f of TUBULACAO_PLUVIAL) {
    for (const tipo of f.tipos) {
      it(`${f.id} tipo ${tipo.id}: diâmetros do DN do tipo e pontas apontando para fora`, () => {
        const env = ambiente(f, tipo.id);
        const dn = Number(tipo.valores['DN']);
        const dn2 = Number(tipo.valores['DN2']);
        const ligacoes = f.ligacoes ?? [];
        const posicoes = ligacoes.map((l) => vetor(l.posicao, env));
        const media = (i: 0 | 1 | 2): number => posicoes.reduce((s, p) => s + p[i], 0) / posicoes.length;
        const centro: V = [media(0), media(1), media(2)];
        ligacoes.forEach((l, i) => {
          const esperado = f.id === 'fam_pluvial_reducao' && l.id === 'b' ? dn2 : dn;
          expect(proximo(numero(l.diametro ?? '0', env), esperado)).toBe(true);
          const direcao = vetor(l.direcao, env);
          expect(norma(direcao)).toBeGreaterThan(0);
          // Com uma ponta só (tampão e ralo) o centro dos pontos é o próprio ponto: confere-se a direção −Z, da origem.
          if (ligacoes.length === 1) expect(direcao).toEqual([0, 0, -1]);
          else expect(dot(sub(posicoes[i] ?? centro, centro), direcao)).toBeGreaterThan(0);
        });
      });
    }
  }

  it('tubo reto: ponta A na origem saindo para −Z, ponta B em z = L saindo para +Z', () => {
    const env = ambiente(FAMILIA_TUBO_PLUVIAL, 'dn100');
    expect(vetor(ligacao(FAMILIA_TUBO_PLUVIAL, 'a').posicao, env)).toEqual([0, 0, 0]);
    expect(vetor(ligacao(FAMILIA_TUBO_PLUVIAL, 'a').direcao, env)).toEqual([0, 0, -1]);
    expect(vetor(ligacao(FAMILIA_TUBO_PLUVIAL, 'b').posicao, env)[2]).toBe(numero('L', env));
    expect(vetor(ligacao(FAMILIA_TUBO_PLUVIAL, 'b').direcao, env)).toEqual([0, 0, 1]);
  });

  it('as 10 famílias têm todas as ligações no domínio pluvial e no sistema Pluvial', () => {
    for (const f of TUBULACAO_PLUVIAL) {
      for (const l of f.ligacoes ?? []) {
        expect(l.dominio, `${f.id}.${l.id}`).toBe('pluvial');
        expect(l.sistema, `${f.id}.${l.id}`).toBe('Pluvial');
      }
    }
  });

  it('tubo dn100: De = 100, e = 3.2 e Lf = 60, os mesmos valores das tabelas pluviais', () => {
    const envTubo = ambiente(FAMILIA_TUBO_PLUVIAL, 'dn100');
    expect(numero('De', envTubo)).toBe(100);
    expect(numero('e', envTubo)).toBe(3.2);
    const envCurva = ambiente(porId('fam_pluvial_curva45'), 'dn100');
    expect(numero('Lf', envCurva)).toBe(60);
    // E os valores esperados são os das tabelas editáveis do apoio (nada digitado só na fórmula).
    expect(daTabela(TABELA_DE, 100)).toBe(100);
    expect(daTabela(TABELA_ESPESSURA, 100)).toBe(3.2);
    expect(daTabela(TABELA_ENCAIXE, 100)).toBe(60);
  });
});

describe('águas pluviais: caixa de areia e ralo', () => {
  const caixa = porId('fam_pluvial_caixa_areia');
  const ralo = porId('fam_pluvial_ralo');

  it('caixa de areia tem 2 ligações (entrada e saída), as duas pluviais, e o tipo DN 100', () => {
    expect(caixa.categoria).toBe('reservatorio');
    expect((caixa.ligacoes ?? []).length).toBe(2);
    expect(ligacao(caixa, 'entrada').dominio).toBe('pluvial');
    expect(ligacao(caixa, 'saida').dominio).toBe('pluvial');
    expect(ligacao(caixa, 'entrada').sistema).toBe('Pluvial');
    expect(ligacao(caixa, 'saida').sistema).toBe('Pluvial');
    expect(caixa.tipoPadrao).toBe('dn100');
    expect(ambiente(caixa, 'dn100').DN).toBe(100);
  });

  it('ralo pluvial tem 1 ligação de saída no domínio pluvial, saindo para −Z', () => {
    expect(ralo.categoria).toBe('reservatorio');
    expect((ralo.ligacoes ?? []).length).toBe(1);
    const saida = ligacao(ralo, 'saida');
    expect(saida.dominio).toBe('pluvial');
    expect(saida.sistema).toBe('Pluvial');
    expect(saida.posicao).toEqual(['0', '0', '0']);
    expect(saida.direcao).toEqual(['0', '0', '-1']);
  });
});

describe('águas pluviais: geometria das curvas', () => {
  for (const raio of ['curta', 'longa']) {
    it(`curva 90° (${raio}): arco de raio Rc, caminho começa em A e termina em B, tangente final +X`, () => {
      const f = porId('fam_pluvial_curva90');
      const env = ambiente(f, 'dn100', { raio });
      const rc = numero('Rc', env);
      expect(proximo(rc, raio === 'longa' ? 2 * numero('De', env) : numero('De', env))).toBe(true);
      const A = vetor(ligacao(f, 'a').posicao, env);
      const B = vetor(ligacao(f, 'b').posicao, env);
      const dirB = vetor(ligacao(f, 'b').direcao, env);
      const C: V = [rc, 0, 0];
      expect(proximo(norma(sub(A, C)), rc)).toBe(true);
      expect(proximo(norma(sub(B, C)), rc)).toBe(true);
      expect(dirB).toEqual([1, 0, 0]);
      expect(proximo(dot(sub(B, C), dirB), 0)).toBe(true);
      const forma = f.corpos?.[0]?.forma;
      if (forma?.tipo !== 'varredura') throw new Error('curva 90° deve ser varredura');
      const pontos = forma.caminho.pontos.map((p) => vetor(p, env));
      expect(pontos[0]).toEqual(A);
      expect(pontos[pontos.length - 1]).toEqual(B);
    });

    it(`curva 45° (${raio}): tangente de corte Tg = Rc·tan(22,5°), arco tangente às duas retas, pontas com trecho reto Lf`, () => {
      const f = porId('fam_pluvial_curva45');
      const env = ambiente(f, 'dn100', { raio });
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
      const forma = f.corpos?.[0]?.forma;
      if (forma?.tipo !== 'varredura') throw new Error('curva 45° deve ser varredura');
      const pontos = forma.caminho.pontos.map((p) => vetor(p, env));
      expect(pontos[0]).toEqual(A);
      expect(pontos[pontos.length - 1]).toEqual(B);
    });
  }
});
