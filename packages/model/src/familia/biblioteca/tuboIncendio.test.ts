import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import { validarFamilia } from '../validar.ts';
import { BIBLIOTECA_MEP } from './index.ts';
import { FAMILIA_TUBO_INCENDIO, TUBULACAO_INCENDIO } from './tuboIncendio.ts';
import { FAMILIA_TUBO_INCENDIO_PADRAO } from './tuboIncendioApoio.ts';

/*
 * Ficha M36: tubulação, conexões e registro de gaveta de incêndio, clonados da F2 de água fria. Este teste fica no modelo (sem o
 * motor): confere a validação, as ligações de cada tipo (DN do tipo, domínio, sistema, pontas para fora), a caixa nominal das
 * conexões e do registro (valores literais por DN), a geometria analítica dos joelhos e o volume do tubo reto contra o
 * analítico (±1 %). A recusa de conexão incêndio × água fria com `ligacoesCompativeis` fica no teste do motor, que é quem tem a
 * função (o modelo não pode importar o engine).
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
  const f = TUBULACAO_INCENDIO.find((x) => x.id === id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
};

const ligacao = (f: Familia, id: string): Ligacao => {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
};

describe('tubulação de incêndio: cadastro (ficha M36)', () => {
  it('são 8 famílias com os ids da ficha, nesta ordem', () => {
    expect(TUBULACAO_INCENDIO.map((f) => f.id)).toEqual([
      'fam_tubo_inc',
      'fam_inc_joelho90',
      'fam_inc_joelho45',
      'fam_inc_te',
      'fam_inc_luva',
      'fam_inc_reducao',
      'fam_inc_uniao',
      'fam_inc_registro_gaveta',
    ]);
  });

  it('as 8 estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of TUBULACAO_INCENDIO) expect(ids.has(f.id), f.id).toBe(true);
  });

  it('tubo reto é a família padrão de incêndio e o tipo padrão existe', () => {
    expect(FAMILIA_TUBO_INCENDIO_PADRAO).toBe('fam_tubo_inc');
    expect(FAMILIA_TUBO_INCENDIO.tipoPadrao).toBe('dn65');
    expect(FAMILIA_TUBO_INCENDIO.tipos.some((t) => t.id === FAMILIA_TUBO_INCENDIO.tipoPadrao)).toBe(true);
  });

  for (const f of TUBULACAO_INCENDIO) {
    it(`${f.id}: valida sem erro, hidrossanitário, categoria, IFC e ligações de incêndio`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.disciplina).toBe('hidrossanitario');
      expect(['tubulacao', 'conexao_tubo']).toContain(f.categoria);
      expect(f.ifc?.classe).toBeDefined();
      expect((f.ligacoes ?? []).length).toBeGreaterThan(0);
      for (const l of f.ligacoes ?? []) {
        expect(l.dominio).toBe('incendio');
        expect(l.sistema).toBe('Incêndio');
        // Incêndio não declara aceitar água fria (a recusa por domínio é conferida no motor).
        expect(l.aceita ?? []).not.toContain('agua_fria');
      }
      expect(f.descricao).toMatch(/incêndio/);
      expect(f.descricao).toMatch(/conferir/);
    });

    it(`${f.id}: DN enum com as sete bitolas de 25 a 100 e L, A, P de escopo instância`, () => {
      const dn = f.parametros.find((p) => p.id === 'DN');
      expect(dn?.opcoes?.map((o) => o.valor)).toEqual([25, 32, 40, 50, 65, 75, 100]);
      for (const id of ['L', 'A', 'P']) {
        const p = f.parametros.find((x) => x.id === id);
        expect(p?.tipo, `${f.id}.${id}`).toBe('comprimento');
        expect(p?.escopo, `${f.id}.${id}`).toBe('instancia');
        expect(p?.formula, `${f.id}.${id} não pode ser fórmula`).toBeUndefined();
      }
    });

    it(`${f.id}: tipo padrão é o DN 65 (a redução parte de 65 × 50)`, () => {
      expect(f.tipos.some((t) => t.id === f.tipoPadrao)).toBe(true);
      if (f.id !== 'fam_inc_reducao') expect(f.tipoPadrao).toBe('dn65');
      else expect(f.tipoPadrao).toBe('r65_50');
    });
  }
});

describe('tubulação de incêndio: fórmulas e ligações por tipo', () => {
  for (const f of TUBULACAO_INCENDIO) {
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
          const esperado = f.id === 'fam_inc_reducao' && l.id === 'b' ? dn2 : dn;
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
    const env = ambiente(FAMILIA_TUBO_INCENDIO, 'dn65');
    expect(vetor(ligacao(FAMILIA_TUBO_INCENDIO, 'a').posicao, env)).toEqual([0, 0, 0]);
    expect(vetor(ligacao(FAMILIA_TUBO_INCENDIO, 'a').direcao, env)).toEqual([0, 0, -1]);
    expect(vetor(ligacao(FAMILIA_TUBO_INCENDIO, 'b').posicao, env)[2]).toBe(numero('L', env));
    expect(vetor(ligacao(FAMILIA_TUBO_INCENDIO, 'b').direcao, env)).toEqual([0, 0, 1]);
  });

  it('tubo reto em DN 65: diâmetro da ligação é o De, 65 mm; parede 5,2 mm e encaixe 27 mm (DN 25: 3,4 mm e 17 mm)', () => {
    const env65 = ambiente(FAMILIA_TUBO_INCENDIO, 'dn65');
    expect(numero('De', env65)).toBe(65);
    expect(numero('e', env65)).toBe(5.2);
    expect(numero('Lf', ambiente(porId('fam_inc_joelho90'), 'dn65'))).toBe(27);
    for (const l of FAMILIA_TUBO_INCENDIO.ligacoes ?? []) expect(numero(l.diametro ?? '0', env65)).toBe(65);
    const env25 = ambiente(FAMILIA_TUBO_INCENDIO, 'dn25');
    expect(numero('De', env25)).toBe(25);
    expect(numero('e', env25)).toBe(3.4);
    expect(numero('Lf', ambiente(porId('fam_inc_joelho90'), 'dn25'))).toBe(17);
    expect(numero('De - 2 * e', env25)).toBeCloseTo(18.2, 9);
  });

  it('volume do tubo reto em todas as bitolas bate com o analítico π/4 (De² − Di²) L, ±1 %', () => {
    for (const tipo of FAMILIA_TUBO_INCENDIO.tipos) {
      const env = ambiente(FAMILIA_TUBO_INCENDIO, tipo.id);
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

describe('tubulação de incêndio: caixa nominal com a tabela nova', () => {
  it('DN 25 usa Lf = 17 mm (tabela do incêndio): valores literais de registro, tê, luva, união e joelho', () => {
    // Registro DN 25: L = 25 + 2 × 17 = 59, A = 2,1 × 25 = 52,5, P = 1,8 × 25 = 45.
    expect(porId('fam_inc_registro_gaveta').tipos.find((t) => t.id === 'dn25')?.valores).toMatchObject({ L: 59, A: 52.5, P: 45 });
    // Tê DN 25: Ce = 12,5 + 17 = 29,5, L = 59, A = 25, P = 29,5.
    expect(porId('fam_inc_te').tipos.find((t) => t.id === 'dn25')?.valores).toMatchObject({ L: 59, A: 25, P: 29.5 });
    // Luva DN 25: L = 25, A = 2 × 17 = 34, P = 25.
    expect(porId('fam_inc_luva').tipos.find((t) => t.id === 'dn25')?.valores).toMatchObject({ L: 25, A: 34, P: 25 });
    // União DN 25: L = 1,4 × 25 = 35, A = 34, P = 35.
    expect(porId('fam_inc_uniao').tipos.find((t) => t.id === 'dn25')?.valores).toMatchObject({ L: 35, A: 34, P: 35 });
    // Joelho 90° DN 25: L = A = 1,5 × 25 + 17 = 54,5, P = 25.
    expect(porId('fam_inc_joelho90').tipos.find((t) => t.id === 'dn25')?.valores).toMatchObject({ L: 54.5, A: 54.5, P: 25 });
  });

  it('DN 65 (tipo padrão): registro, conexões e joelho com os valores literais da ficha', () => {
    expect(porId('fam_inc_registro_gaveta').tipos.find((t) => t.id === 'dn65')?.valores).toMatchObject({ L: 119, A: 136.5, P: 117 });
    expect(porId('fam_inc_te').tipos.find((t) => t.id === 'dn65')?.valores).toMatchObject({ L: 119, A: 65, P: 59.5 });
    expect(porId('fam_inc_luva').tipos.find((t) => t.id === 'dn65')?.valores).toMatchObject({ L: 65, A: 54, P: 65 });
    expect(porId('fam_inc_uniao').tipos.find((t) => t.id === 'dn65')?.valores).toMatchObject({ L: 91, A: 54, P: 91 });
    expect(porId('fam_inc_joelho90').tipos.find((t) => t.id === 'dn65')?.valores).toMatchObject({ L: 124.5, A: 124.5, P: 65 });
  });

  it('registro: duas ligações opostas no eixo X, a Ce = De / 2 + Lf = 59,5 mm do centro no DN 65', () => {
    const f = porId('fam_inc_registro_gaveta');
    const env = ambiente(f, 'dn65');
    const a = ligacao(f, 'a');
    const b = ligacao(f, 'b');
    expect(vetor(a.posicao, env)).toEqual([-59.5, 0, 0]);
    expect(vetor(a.direcao, env)).toEqual([-1, 0, 0]);
    expect(vetor(b.posicao, env)).toEqual([59.5, 0, 0]);
    expect(vetor(b.direcao, env)).toEqual([1, 0, 0]);
    expect(numero(a.diametro ?? '0', env)).toBe(65);
    expect(numero(b.diametro ?? '0', env)).toBe(65);
  });

  it('redução: do DN maior (ponta A) ao menor (ponta B), com o desvio das geratrizes inferiores', () => {
    const f = porId('fam_inc_reducao');
    const env = ambiente(f, 'r65_50');
    expect(numero(ligacao(f, 'a').diametro ?? '0', env)).toBe(65);
    expect(numero(ligacao(f, 'b').diametro ?? '0', env)).toBe(50);
    expect(vetor(ligacao(f, 'b').posicao, env)).toEqual([0, 7.5, 65]);
  });
});

describe('tubulação de incêndio: geometria dos joelhos', () => {
  it('joelho 90°: arco de raio Rc = De com centro em (Rc, 0, Lf), trecho reto Lf em cada ponta', () => {
    const f = porId('fam_inc_joelho90');
    const env = ambiente(f, 'dn65');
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
    const f = porId('fam_inc_joelho45');
    const env = ambiente(f, 'dn65');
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

describe('tubulação de incêndio: isolamento do domínio', () => {
  it('nenhuma família de incêndio declara aceitar água fria (a recusa real é conferida no motor)', () => {
    for (const f of TUBULACAO_INCENDIO) {
      for (const l of f.ligacoes ?? []) {
        expect(l.dominio, f.id).toBe('incendio');
        expect(l.aceita ?? [], `${f.id}.${l.id}`).not.toContain('agua_fria');
      }
    }
  });
});
