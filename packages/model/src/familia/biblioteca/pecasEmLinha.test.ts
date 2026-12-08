import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Valor } from '../tipos.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import { validarFamilia } from '../validar.ts';
import { BIBLIOTECA_MEP } from './index.ts';
import { PECAS_EM_LINHA } from './pecasEmLinha.ts';
import { DNS_AGUA_FRIA, encaixeDe } from './tuboAguaFriaApoio.ts';

/*
 * Ficha M16: registro de esfera e válvula de retenção de água fria (peças em linha). Este teste fica no modelo (sem o motor): confere
 * o cadastro, a validação, as ligações de cada tipo (DN do tipo, duas pontas opostas no eixo X) e a caixa nominal por DN. O volume
 * dos sólidos fica no teste da biblioteca no motor.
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
const proximo = (a: number, b: number, tol = 1e-6): boolean => Math.abs(a - b) <= tol;

const porId = (id: string): Familia => {
  const f = PECAS_EM_LINHA.find((x) => x.id === id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
};

const ligacao = (f: Familia, id: string): Ligacao => {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
};

describe('peças em linha de água fria (ficha M16): cadastro', () => {
  it('são 2 famílias com os ids da ficha, nesta ordem', () => {
    expect(PECAS_EM_LINHA.map((f) => f.id)).toEqual(['fam_agua_fria_registro_esfera', 'fam_agua_fria_valvula_retencao']);
  });

  it('as duas estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of PECAS_EM_LINHA) expect(ids.has(f.id)).toBe(true);
  });

  for (const f of PECAS_EM_LINHA) {
    it(`${f.id}: valida sem erro, hidrossanitário, conexão de tubo e válvula IFC`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.disciplina).toBe('hidrossanitario');
      expect(f.categoria).toBe('conexao_tubo');
      expect(f.ifc?.classe).toBe('IFCVALVE');
      expect(f.tipoPadrao).toBe('dn25');
      expect(f.tipos.some((t) => t.id === 'dn25')).toBe(true);
    });

    it(`${f.id}: DN enum com as nove bitolas de 20 a 110 e L, A, P de escopo instância e tipo comprimento`, () => {
      const dn = f.parametros.find((p) => p.id === 'DN');
      expect(dn?.opcoes?.map((o) => o.valor)).toEqual([...DNS_AGUA_FRIA]);
      for (const id of ['L', 'A', 'P']) {
        const p = f.parametros.find((x) => x.id === id);
        expect(p?.tipo, `${f.id}.${id}`).toBe('comprimento');
        expect(p?.escopo, `${f.id}.${id}`).toBe('instancia');
        expect(p?.formula, `${f.id}.${id} não pode ser fórmula`).toBeUndefined();
      }
    });
  }
});

describe('peças em linha de água fria (ficha M16): fórmulas e ligações por tipo', () => {
  for (const f of PECAS_EM_LINHA) {
    for (const tipo of f.tipos) {
      it(`${f.id} tipo ${tipo.id}: fórmulas avaliam sem erro e as duas pontas têm o DN do tipo`, () => {
        const env = ambiente(f, tipo.id);
        for (const p of f.parametros) {
          if (p.formula === undefined) continue;
          const r = tentar(p.formula, env);
          expect(r.ok, `${f.id}/${tipo.id}: ${p.id} = ${p.formula}`).toBe(true);
        }
        const dn = Number(tipo.valores['DN']);
        expect(numero('De', env)).toBe(dn);
        for (const id of ['a', 'b']) {
          expect(numero(ligacao(f, id).diametro ?? '0', env), `${f.id}/${tipo.id}/${id}`).toBe(dn);
        }
      });
    }
  }

  it('ligações: ids a e b, domínio agua_fria, sistema "Água fria", fluxo ambos e diâmetro = De (25 → 25 mm; 110 → 110 mm)', () => {
    for (const f of PECAS_EM_LINHA) {
      const l25 = ambiente(f, 'dn25');
      const l110 = ambiente(f, 'dn110');
      for (const id of ['a', 'b']) {
        const l = ligacao(f, id);
        expect(l.dominio).toBe('agua_fria');
        expect(l.sistema).toBe('Água fria');
        expect(l.fluxo).toBe('ambos');
        expect(numero(l.diametro ?? '0', l25)).toBe(25);
        expect(numero(l.diametro ?? '0', l110)).toBe(110);
      }
    }
  });

  it('cada família tem exatamente 2 ligações opostas no eixo X (a em −X saindo para −X; b em +X saindo para +X)', () => {
    for (const f of PECAS_EM_LINHA) {
      const ligacoes = f.ligacoes ?? [];
      expect(ligacoes.map((l) => l.id)).toEqual(['a', 'b']);
      const env = ambiente(f, 'dn25');
      const a = ligacao(f, 'a');
      const b = ligacao(f, 'b');
      // DN 25: Ce = 25 / 2 + 16 = 28,5; pontas opostas em ±X, fora do corpo.
      expect(vetor(a.posicao, env)).toEqual([-28.5, 0, 0]);
      expect(vetor(b.posicao, env)).toEqual([28.5, 0, 0]);
      expect(vetor(a.direcao, env)).toEqual([-1, 0, 0]);
      expect(vetor(b.direcao, env)).toEqual([1, 0, 0]);
      expect(dot(vetor(a.direcao, env), vetor(b.direcao, env))).toBe(-1);
      const centro: V = [0, 0, 0];
      for (const [id, l] of [['a', a], ['b', b]] as const) {
        expect(dot(sub(vetor(l.posicao, env), centro), vetor(l.direcao, env)), `${f.id}/${id} para fora`).toBeGreaterThan(0);
      }
    }
  });
});

describe('peças em linha de água fria (ficha M16): caixa nominal', () => {
  it('tipo dn25: esfera L = 25 + 2·16 = 57, A = 50, P = 55; retenção L = 57, A = 42,5, P = 37,5', () => {
    const esfera = ambiente(porId('fam_agua_fria_registro_esfera'), 'dn25');
    expect(numero('L', esfera)).toBe(57);
    expect(numero('A', esfera)).toBe(50);
    expect(numero('P', esfera)).toBe(55);
    const retencao = ambiente(porId('fam_agua_fria_valvula_retencao'), 'dn25');
    expect(numero('L', retencao)).toBe(57);
    expect(numero('A', retencao)).toBe(42.5);
    expect(numero('P', retencao)).toBe(37.5);
  });

  it('em todos os tipos: L = dn + 2 Lf (Lf lido do apoio) e A e P pelo fator da ficha', () => {
    const fatores: Record<string, { a: number; p: number }> = {
      fam_agua_fria_registro_esfera: { a: 2.0, p: 2.2 },
      fam_agua_fria_valvula_retencao: { a: 1.7, p: 1.5 },
    };
    for (const f of PECAS_EM_LINHA) {
      const fator = fatores[f.id];
      if (!fator) throw new Error(`fatores ausentes para ${f.id}`);
      for (const tipo of f.tipos) {
        const env = ambiente(f, tipo.id);
        const dn = Number(tipo.valores['DN']);
        expect(proximo(numero('L', env), dn + 2 * encaixeDe(dn)), `${f.id}/${tipo.id} L`).toBe(true);
        expect(proximo(numero('A', env), fator.a * dn), `${f.id}/${tipo.id} A`).toBe(true);
        expect(proximo(numero('P', env), fator.p * dn), `${f.id}/${tipo.id} P`).toBe(true);
      }
    }
  });
});
