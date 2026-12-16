import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import { validarFamilia } from '../validar.ts';
import { BIBLIOTECA_MEP } from './index.ts';
import { FAMILIA_TUBO_VENTILACAO, TUBULACAO_VENTILACAO } from './tuboVentilacao.ts';
import { FAMILIA_TUBO_VENTILACAO_PADRAO } from './tuboVentilacaoApoio.ts';

/*
 * Ficha M32: tubulação e conexões de ventilação do esgoto, com o terminal e o adaptador esgoto–ventilação. Este teste fica no
 * modelo (sem o motor): confere a validação, as ligações de cada tipo (DN do tipo, domínio, pontas para fora), a geometria
 * analítica das curvas (arco de raio Rc, tangentes certas nas pontas) e a caixa nominal do terminal.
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
  const f = TUBULACAO_VENTILACAO.find((x) => x.id === id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
};

const ligacao = (f: Familia, id: string): Ligacao => {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
};

describe('tubulação de ventilação: cadastro (ficha M32)', () => {
  it('são 10 famílias com os ids da ficha, nesta ordem', () => {
    expect(TUBULACAO_VENTILACAO.map((f) => f.id)).toEqual([
      'fam_tubo_vent',
      'fam_vent_curva90',
      'fam_vent_curva45',
      'fam_vent_te',
      'fam_vent_juncao45',
      'fam_vent_luva',
      'fam_vent_reducao',
      'fam_vent_tampao',
      'fam_vent_terminal',
      'fam_vent_adaptador_esgoto',
    ]);
  });

  it('as 10 estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of TUBULACAO_VENTILACAO) expect(ids.has(f.id), f.id).toBe(true);
  });

  it('tubo reto é a família padrão do domínio ventilação e o tipo padrão existe', () => {
    expect(FAMILIA_TUBO_VENTILACAO_PADRAO).toBe('fam_tubo_vent');
    expect(FAMILIA_TUBO_VENTILACAO.tipos.some((t) => t.id === FAMILIA_TUBO_VENTILACAO.tipoPadrao)).toBe(true);
  });

  for (const f of TUBULACAO_VENTILACAO) {
    it(`${f.id}: valida sem erro, hidrossanitário, categoria e IFC preenchidos`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.disciplina).toBe('hidrossanitario');
      expect(['tubulacao', 'conexao_tubo', 'terminal_hidraulico']).toContain(f.categoria);
      expect(f.ifc?.classe).toBeDefined();
      expect((f.ligacoes ?? []).length).toBeGreaterThan(0);
    });

    it(`${f.id}: DN enum com as bitolas de 40 a 100`, () => {
      const dn = f.parametros.find((p) => p.id === 'DN');
      expect(dn?.opcoes?.map((o) => o.valor)).toEqual([40, 50, 75, 100]);
    });

    it(`${f.id}: tipo padrão existe (a ventilação usa 50 como ramal)`, () => {
      expect(f.tipos.some((t) => t.id === f.tipoPadrao)).toBe(true);
      if (f.id !== 'fam_vent_reducao') expect(f.tipoPadrao).toBe('dn50');
      else expect(f.tipoPadrao).toBe('r100_75');
    });
  }
});

describe('tubulação de ventilação: ligações por tipo', () => {
  for (const f of TUBULACAO_VENTILACAO) {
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
          const esperado = f.id === 'fam_vent_reducao' && l.id === 'b' ? dn2 : dn;
          expect(proximo(numero(l.diametro ?? '0', env), esperado)).toBe(true);
          const direcao = vetor(l.direcao, env);
          expect(norma(direcao)).toBeGreaterThan(0);
          // Com uma ponta só (tampão e terminal) o centro dos pontos é o próprio ponto: confere-se a direção −Z, da origem.
          if (ligacoes.length === 1) expect(direcao).toEqual([0, 0, -1]);
          else expect(dot(sub(posicoes[i] ?? centro, centro), direcao)).toBeGreaterThan(0);
        });
      });
    }
  }

  it('tubo reto: ponta A na origem saindo para −Z, ponta B em z = L saindo para +Z, DN 50 → 50 mm', () => {
    const env = ambiente(FAMILIA_TUBO_VENTILACAO, 'dn50');
    expect(vetor(ligacao(FAMILIA_TUBO_VENTILACAO, 'a').posicao, env)).toEqual([0, 0, 0]);
    expect(vetor(ligacao(FAMILIA_TUBO_VENTILACAO, 'a').direcao, env)).toEqual([0, 0, -1]);
    expect(vetor(ligacao(FAMILIA_TUBO_VENTILACAO, 'b').posicao, env)[2]).toBe(numero('L', env));
    expect(vetor(ligacao(FAMILIA_TUBO_VENTILACAO, 'b').direcao, env)).toEqual([0, 0, 1]);
    expect(numero(ligacao(FAMILIA_TUBO_VENTILACAO, 'a').diametro ?? '0', env)).toBe(50);
    expect(numero(ligacao(FAMILIA_TUBO_VENTILACAO, 'b').diametro ?? '0', env)).toBe(50);
  });

  it('tubulações e conexões clonadas usam o domínio ventilação e o sistema Ventilação', () => {
    for (const f of TUBULACAO_VENTILACAO) {
      if (f.id === 'fam_vent_adaptador_esgoto') continue;
      for (const l of f.ligacoes ?? []) {
        expect(l.dominio, `${f.id}.${l.id}`).toBe('ventilacao');
        expect(l.sistema, `${f.id}.${l.id}`).toBe('Ventilação');
      }
    }
  });

  it('adaptador esgoto–ventilação tem uma ligação de esgoto e uma de ventilação, as duas com o DN', () => {
    const f = porId('fam_vent_adaptador_esgoto');
    const esgoto = ligacao(f, 'esgoto');
    const vent = ligacao(f, 'vent');
    expect(esgoto.dominio).toBe('esgoto');
    expect(esgoto.sistema).toBe('Esgoto primário');
    expect(vent.dominio).toBe('ventilacao');
    expect(vent.sistema).toBe('Ventilação');
    const env = ambiente(f, 'dn50');
    expect(numero(esgoto.diametro ?? '0', env)).toBe(50);
    expect(numero(vent.diametro ?? '0', env)).toBe(50);
  });
});

describe('tubulação de ventilação: geometria das curvas', () => {
  for (const raio of ['curta', 'longa']) {
    it(`curva 90° (${raio}): arco de raio Rc, caminho começa em A e termina em B, tangente final +X`, () => {
      const f = porId('fam_vent_curva90');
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
      const f = porId('fam_vent_curva45');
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

describe('tubulação de ventilação: terminal e adaptador', () => {
  const terminal = porId('fam_vent_terminal');
  const adaptador = porId('fam_vent_adaptador_esgoto');

  it('terminal tem 1 ligação de ventilação na base, saindo para −Z', () => {
    expect(terminal.categoria).toBe('terminal_hidraulico');
    expect(terminal.ifc?.classe).toBe('IFCSTACKTERMINAL');
    expect((terminal.ligacoes ?? []).length).toBe(1);
    const a = ligacao(terminal, 'a');
    expect(a.dominio).toBe('ventilacao');
    expect(a.sistema).toBe('Ventilação');
    expect(a.posicao).toEqual(['0', '0', '0']);
    expect(a.direcao).toEqual(['0', '0', '-1']);
  });

  it('terminal dn50: caixa nominal L = 90, P = 90, A = 170 e tubo Lt = 150', () => {
    const tipo = terminal.tipos.find((t) => t.id === 'dn50');
    expect(tipo?.valores).toMatchObject({ DN: 50, L: 90, P: 90, A: 170 });
    expect(numero('Lt', ambiente(terminal, 'dn50'))).toBe(150);
  });

  it('terminal: corpos tubo e chapéu, com o chapéu acima do tubo', () => {
    expect(terminal.corpos?.map((c) => c.id)).toEqual(['tubo', 'chapeu']);
    expect(terminal.corpos?.find((c) => c.id === 'chapeu')?.papel).toBe('tampa');
    const env = ambiente(terminal, 'dn50');
    const chapeu = terminal.corpos?.find((c) => c.id === 'chapeu');
    const origem = chapeu?.quadro.origem.map((s) => numero(s, env)) ?? [];
    expect(origem[0]).toBe(0);
    expect(origem[1]).toBe(0);
    expect(proximo(origem[2] ?? NaN, numero('Lt', env) + 50 * 0.15)).toBe(true);
  });

  it('adaptador esgoto–ventilação: anel curto Ll = 2 Lf e caixa dn50 L = 50, P = 50, A = 80', () => {
    expect(adaptador.categoria).toBe('conexao_tubo');
    expect(adaptador.ifc?.classe).toBe('IFCPIPEFITTING');
    expect((adaptador.ligacoes ?? []).length).toBe(2);
    const env = ambiente(adaptador, 'dn50');
    expect(numero('Ll', env)).toBe(80);
    expect(numero('Lf', env)).toBe(40);
    const tipo = adaptador.tipos.find((t) => t.id === 'dn50');
    expect(tipo?.valores).toMatchObject({ DN: 50, L: 50, P: 50, A: 80 });
  });
});
