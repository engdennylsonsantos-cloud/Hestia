import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import { validarFamilia } from '../validar.ts';
import { BIBLIOTECA_MEP } from './index.ts';
import { FAMILIA_TUBO_AGUA_QUENTE, TUBULACAO_AGUA_QUENTE } from './tuboAguaQuente.ts';
import { FAMILIA_TUBO_AGUA_QUENTE_PADRAO } from './tuboAguaQuenteApoio.ts';

/*
 * Ficha M34: tubulação e conexões de água quente (CPVC), clonadas da F2 de água fria. Este teste fica no modelo (sem o motor):
 * confere a validação, as ligações de cada tipo (DN do tipo, domínio, sistema, pontas para fora), a caixa nominal dos registros
 * e das conexões (valores literais por DN) e a geometria analítica dos joelhos. O volume é o da área do perfil × comprimento,
 * não o da malha (a malha fica no engine).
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
  const f = TUBULACAO_AGUA_QUENTE.find((x) => x.id === id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
};

const ligacao = (f: Familia, id: string): Ligacao => {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
};

describe('tubulação de água quente: cadastro (ficha M34)', () => {
  it('são 9 famílias com os ids da ficha, nesta ordem', () => {
    expect(TUBULACAO_AGUA_QUENTE.map((f) => f.id)).toEqual([
      'fam_tubo_aq',
      'fam_aq_joelho90',
      'fam_aq_joelho45',
      'fam_aq_te',
      'fam_aq_luva',
      'fam_aq_reducao',
      'fam_aq_uniao',
      'fam_aq_registro_gaveta',
      'fam_aq_registro_pressao',
    ]);
  });

  it('as 9 estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of TUBULACAO_AGUA_QUENTE) expect(ids.has(f.id), f.id).toBe(true);
  });

  it('tubo reto é a família padrão de água quente e o tipo padrão existe', () => {
    expect(FAMILIA_TUBO_AGUA_QUENTE_PADRAO).toBe('fam_tubo_aq');
    expect(FAMILIA_TUBO_AGUA_QUENTE.tipoPadrao).toBe('dn22');
    expect(FAMILIA_TUBO_AGUA_QUENTE.tipos.some((t) => t.id === FAMILIA_TUBO_AGUA_QUENTE.tipoPadrao)).toBe(true);
  });

  for (const f of TUBULACAO_AGUA_QUENTE) {
    it(`${f.id}: valida sem erro, hidrossanitário, categoria, IFC e ligações de água quente`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.disciplina).toBe('hidrossanitario');
      expect(['tubulacao', 'conexao_tubo']).toContain(f.categoria);
      expect(f.ifc?.classe).toBeDefined();
      expect((f.ligacoes ?? []).length).toBeGreaterThan(0);
      for (const l of f.ligacoes ?? []) {
        expect(l.dominio).toBe('agua_quente');
        expect(l.sistema).toBe('Água quente');
      }
      expect(f.descricao).toMatch(/água quente/);
    });

    it(`${f.id}: DN enum com as seis bitolas de 15 a 54 e L, A, P de escopo instância`, () => {
      const dn = f.parametros.find((p) => p.id === 'DN');
      expect(dn?.opcoes?.map((o) => o.valor)).toEqual([15, 22, 28, 35, 42, 54]);
      for (const id of ['L', 'A', 'P']) {
        const p = f.parametros.find((x) => x.id === id);
        expect(p?.tipo, `${f.id}.${id}`).toBe('comprimento');
        expect(p?.escopo, `${f.id}.${id}`).toBe('instancia');
        expect(p?.formula, `${f.id}.${id} não pode ser fórmula`).toBeUndefined();
      }
    });

    it(`${f.id}: tipo padrão é o DN 22 (a redução parte de 22 × 15)`, () => {
      expect(f.tipos.some((t) => t.id === f.tipoPadrao)).toBe(true);
      if (f.id !== 'fam_aq_reducao') expect(f.tipoPadrao).toBe('dn22');
      else expect(f.tipoPadrao).toBe('r22_15');
    });
  }
});

describe('tubulação de água quente: fórmulas e ligações por tipo', () => {
  for (const f of TUBULACAO_AGUA_QUENTE) {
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
          const esperado = f.id === 'fam_aq_reducao' && l.id === 'b' ? dn2 : dn;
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
    const env = ambiente(FAMILIA_TUBO_AGUA_QUENTE, 'dn22');
    expect(vetor(ligacao(FAMILIA_TUBO_AGUA_QUENTE, 'a').posicao, env)).toEqual([0, 0, 0]);
    expect(vetor(ligacao(FAMILIA_TUBO_AGUA_QUENTE, 'a').direcao, env)).toEqual([0, 0, -1]);
    expect(vetor(ligacao(FAMILIA_TUBO_AGUA_QUENTE, 'b').posicao, env)[2]).toBe(numero('L', env));
    expect(vetor(ligacao(FAMILIA_TUBO_AGUA_QUENTE, 'b').direcao, env)).toEqual([0, 0, 1]);
  });

  it('tubo reto em DN 22: diâmetro da ligação é o De, 22 mm (DN 15: 15 mm)', () => {
    const env22 = ambiente(FAMILIA_TUBO_AGUA_QUENTE, 'dn22');
    expect(numero('De', env22)).toBe(22);
    for (const l of FAMILIA_TUBO_AGUA_QUENTE.ligacoes ?? []) expect(numero(l.diametro ?? '0', env22)).toBe(22);
    const env15 = ambiente(FAMILIA_TUBO_AGUA_QUENTE, 'dn15');
    expect(numero('De', env15)).toBe(15);
    expect(numero('e', env15)).toBe(1.6);
    expect(numero('De - 2 * e', env15)).toBeCloseTo(11.8, 9);
  });

  it('volume do tubo reto em todas as bitolas bate com o analítico π/4 (De² − Di²) L, ±1 %', () => {
    for (const tipo of FAMILIA_TUBO_AGUA_QUENTE.tipos) {
      const env = ambiente(FAMILIA_TUBO_AGUA_QUENTE, tipo.id);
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

describe('tubulação de água quente: caixa nominal com a tabela de encaixe nova', () => {
  it('DN 15 usa Lf = 11 mm (tabela da água quente; a tabela da água fria não tem DN 15)', () => {
    // Registro de gaveta DN 15: L = 15 + 2 × 11 = 37, A = 2,1 × 15 = 31,5, P = 1,8 × 15 = 27.
    expect(porId('fam_aq_registro_gaveta').tipos.find((t) => t.id === 'dn15')?.valores).toMatchObject({ L: 37, A: 31.5, P: 27 });
    // Registro de pressão DN 15: profundidade 1,6 × 15 = 24.
    expect(porId('fam_aq_registro_pressao').tipos.find((t) => t.id === 'dn15')?.valores).toMatchObject({ L: 37, A: 31.5, P: 24 });
  });

  it('DN 22: registros e conexões com os valores literais da ficha', () => {
    expect(porId('fam_aq_registro_gaveta').tipos.find((t) => t.id === 'dn22')?.valores).toMatchObject({ L: 52, A: 46.2, P: 39.6 });
    expect(porId('fam_aq_registro_pressao').tipos.find((t) => t.id === 'dn22')?.valores).toMatchObject({ L: 52, A: 46.2, P: 35.2 });
    expect(porId('fam_aq_te').tipos.find((t) => t.id === 'dn22')?.valores).toMatchObject({ L: 52, A: 22, P: 26 });
    expect(porId('fam_aq_luva').tipos.find((t) => t.id === 'dn22')?.valores).toMatchObject({ L: 22, A: 30, P: 22 });
    expect(porId('fam_aq_uniao').tipos.find((t) => t.id === 'dn22')?.valores).toMatchObject({ L: 30.8, A: 30, P: 30.8 });
    expect(porId('fam_aq_joelho90').tipos.find((t) => t.id === 'dn22')?.valores).toMatchObject({ L: 48, A: 48, P: 22 });
  });

  it('registros: duas ligações opostas no eixo X, a Ce = De / 2 + Lf = 26 mm do centro no DN 22', () => {
    for (const id of ['fam_aq_registro_gaveta', 'fam_aq_registro_pressao']) {
      const f = porId(id);
      const env = ambiente(f, 'dn22');
      const a = ligacao(f, 'a');
      const b = ligacao(f, 'b');
      expect(vetor(a.posicao, env)).toEqual([-26, 0, 0]);
      expect(vetor(a.direcao, env)).toEqual([-1, 0, 0]);
      expect(vetor(b.posicao, env)).toEqual([26, 0, 0]);
      expect(vetor(b.direcao, env)).toEqual([1, 0, 0]);
      expect(numero(a.diametro ?? '0', env)).toBe(22);
      expect(numero(b.diametro ?? '0', env)).toBe(22);
    }
  });

  it('redução: do DN maior (ponta A) ao menor (ponta B), com o desvio das geratrizes inferiores', () => {
    const f = porId('fam_aq_reducao');
    const env = ambiente(f, 'r22_15');
    expect(numero(ligacao(f, 'a').diametro ?? '0', env)).toBe(22);
    expect(numero(ligacao(f, 'b').diametro ?? '0', env)).toBe(15);
    expect(vetor(ligacao(f, 'b').posicao, env)).toEqual([0, 3.5, 22]);
  });
});

describe('tubulação de água quente: geometria dos joelhos', () => {
  it('joelho 90°: arco de raio Rc = De com centro em (Rc, 0, Lf), trecho reto Lf em cada ponta', () => {
    const f = porId('fam_aq_joelho90');
    const env = ambiente(f, 'dn22');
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
    const f = porId('fam_aq_joelho45');
    const env = ambiente(f, 'dn22');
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
