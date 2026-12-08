import { describe, expect, it } from 'vitest';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Peca, Valor } from '../tipos.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import { validarFamilia } from '../validar.ts';
import { APARELHOS_COZINHA_SERVICO } from './aparelhosCozinhaServico.ts';
import { BIBLIOTECA_MEP } from './index.ts';

/*
 * Ficha M40: pia de cozinha, tanque de lavar roupa e máquina de lavar roupa. Este teste fica no modelo (sem o motor): confere a
 * validação, o cadastro na biblioteca MEP, as fórmulas, as peças sólidas, a altura coerente e as pontas de cada tipo (posição,
 * direção +y normalizada, DN, domínio e sistema). Os números são os da ficha, escritos de forma literal.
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

const proximo = (a: number, b: number, tol = 1e-6): boolean => Math.abs(a - b) <= tol;

const porId = (id: string): Familia => {
  const f = APARELHOS_COZINHA_SERVICO.find((x) => x.id === id);
  if (!f) throw new Error(`família ausente: ${id}`);
  return f;
};

const ligacao = (f: Familia, id: string): Ligacao => {
  const l = f.ligacoes?.find((x) => x.id === id);
  if (!l) throw new Error(`ligação ausente: ${f.id}.${id}`);
  return l;
};

/** Volume (mm³) da peça pela sua extensão nos três eixos (o contorno não muda o sinal do volume). */
function volumeDaPeca(p: Peca, env: Env): number {
  const a = numero(p.tamanho[0] ?? '0', env);
  const b = numero(p.tamanho[1] ?? '0', env);
  const e = numero(p.espessura, env);
  return p.eixo === 'x' ? e * a * b : p.eixo === 'y' ? a * e * b : a * b * e;
}

/** Topo da peça (z da origem + altura no eixo z): espessura no eixo z ou `tamanho[1]` nos eixos x e y. */
function topoDaPeca(p: Peca, env: Env): number {
  const z = numero(p.origem[2] ?? '0', env);
  const altura = p.eixo === 'z' ? numero(p.espessura, env) : numero(p.tamanho[1] ?? '0', env);
  return z + altura;
}

describe('aparelhos de cozinha e serviço (ficha M40): cadastro', () => {
  it('são 3 famílias com os ids da ficha, nesta ordem', () => {
    expect(APARELHOS_COZINHA_SERVICO.map((f) => f.id)).toEqual(['fam_pia_cozinha', 'fam_tanque_lavar', 'fam_maquina_lavar_roupa']);
  });

  it('as 3 estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of APARELHOS_COZINHA_SERVICO) expect(ids.has(f.id), f.id).toBe(true);
  });

  for (const f of APARELHOS_COZINHA_SERVICO) {
    it(`${f.id}: valida sem erro, louça hidrossanitária com terminal sanitário`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.categoria).toBe('loucas');
      expect(f.disciplina).toBe('hidrossanitario');
      expect(f.ifc?.classe).toBe('IFCSANITARYTERMINAL');
      expect((f.ligacoes ?? []).length).toBeGreaterThan(0);
    });

    it(`${f.id}: toda ligação tem sistema preenchido e aponta para a parede (+y, y = P)`, () => {
      for (const tipo of f.tipos) {
        const env = ambiente(f, tipo.id);
        const P = numero('P', env);
        for (const l of f.ligacoes ?? []) {
          expect(typeof l.sistema === 'string' && l.sistema !== '', `${f.id}.${l.id}: sistema`).toBe(true);
          const posicao = vetor(l.posicao, env);
          const direcao = vetor(l.direcao, env);
          expect(proximo(posicao[1], P), `${f.id}/${tipo.id}.${l.id}: y = P`).toBe(true);
          expect(direcao).toEqual([0, 1, 0]);
          expect(Math.hypot(...direcao), `${f.id}.${l.id}: direção normalizada`).toBeCloseTo(1, 9);
        }
      }
    });

    it(`${f.id}: símbolo de planta substitui a geometria e tem ao menos dois primitivos`, () => {
      expect((f.simbolos ?? []).length).toBe(1);
      const s = f.simbolos?.[0];
      expect(s?.vistas).toEqual(['planta']);
      expect(s?.plano).toBe('xy');
      expect(s?.substituiGeometria).toBe(true);
      expect((s?.primitivos ?? []).length).toBeGreaterThanOrEqual(2);
    });
  }
});

describe('aparelhos de cozinha e serviço (ficha M40): por tipo', () => {
  for (const f of APARELHOS_COZINHA_SERVICO) {
    for (const tipo of f.tipos) {
      it(`${f.id} tipo ${tipo.id}: fórmulas numéricas e peças sólidas (volume positivo)`, () => {
        const env = ambiente(f, tipo.id);
        for (const p of f.parametros) {
          if (p.formula === undefined) continue;
          const r = tentar(p.formula, env);
          expect(r.ok && typeof r.valor === 'number' && Number.isFinite(r.valor), `${f.id}/${tipo.id}: ${p.id}`).toBe(true);
        }
        expect(f.pecas.length).toBeGreaterThan(0);
        for (const peca of f.pecas) {
          expect(peca.vazio, `${f.id}/${tipo.id}.${peca.id}: vazio`).not.toBe(true);
          expect(typeof peca.material === 'string' && peca.material !== '', `${f.id}/${tipo.id}.${peca.id}: material`).toBe(true);
          expect(volumeDaPeca(peca, env), `${f.id}/${tipo.id}.${peca.id}: volume`).toBeGreaterThan(0);
        }
      });

      it(`${f.id} tipo ${tipo.id}: altura A coerente com o topo das peças`, () => {
        const env = ambiente(f, tipo.id);
        const A = numero('A', env);
        expect(A).toBe(Number(tipo.valores['A']));
        const topo = Math.max(...f.pecas.map((p) => topoDaPeca(p, env)));
        expect(proximo(topo, A), `${f.id}/${tipo.id}: topo ${topo} x A ${A}`).toBe(true);
        for (const l of f.ligacoes ?? []) {
          const z = vetor(l.posicao, env)[2];
          expect(z, `${f.id}/${tipo.id}.${l.id}: altura do ponto`).toBeGreaterThanOrEqual(0);
          expect(z, `${f.id}/${tipo.id}.${l.id}: altura do ponto`).toBeLessThanOrEqual(1500);
        }
      });
    }
  }
});

describe('aparelhos de cozinha e serviço (ficha M40): números da ficha', () => {
  it('pia pia120: água fria (525, 550, 650) DN 20, água quente (675, 550, 650) DN 22, esgoto (600, 550, 500) DN 50', () => {
    const f = porId('fam_pia_cozinha');
    const env = ambiente(f, 'pia120');
    expect(numero('mf', env)).toBe(75);

    const fria = ligacao(f, 'agua_fria');
    expect(vetor(fria.posicao, env)).toEqual([525, 550, 650]);
    expect(numero(fria.diametro ?? '0', env)).toBe(20);
    expect([fria.dominio, fria.sistema, fria.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);

    const quente = ligacao(f, 'agua_quente');
    expect(vetor(quente.posicao, env)).toEqual([675, 550, 650]);
    expect(numero(quente.diametro ?? '0', env)).toBe(22);
    expect([quente.dominio, quente.sistema, quente.fluxo]).toEqual(['agua_quente', 'Água quente', 'entrada']);

    const esgoto = ligacao(f, 'esgoto');
    expect(vetor(esgoto.posicao, env)).toEqual([600, 550, 500]);
    expect(numero(esgoto.diametro ?? '0', env)).toBe(50);
    expect([esgoto.dominio, esgoto.sistema, esgoto.fluxo]).toEqual(['esgoto', 'Esgoto primário', 'saida']);

    for (const l of f.ligacoes ?? []) expect(vetor(l.direcao, env)).toEqual([0, 1, 0]);
    expect(numero('A', env)).toBe(numero('hB', env));
  });

  it('tanque tanque60: água fria (300, 550, 650) DN 20 e esgoto (300, 550, 500) DN 40', () => {
    const f = porId('fam_tanque_lavar');
    const env = ambiente(f, 'tanque60');

    const fria = ligacao(f, 'agua_fria');
    expect(vetor(fria.posicao, env)).toEqual([300, 550, 650]);
    expect(numero(fria.diametro ?? '0', env)).toBe(20);
    expect([fria.dominio, fria.sistema, fria.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);

    const esgoto = ligacao(f, 'esgoto');
    expect(vetor(esgoto.posicao, env)).toEqual([300, 550, 500]);
    expect(numero(esgoto.diametro ?? '0', env)).toBe(40);
    expect([esgoto.dominio, esgoto.sistema, esgoto.fluxo]).toEqual(['esgoto', 'Esgoto primário', 'saida']);

    for (const l of f.ligacoes ?? []) expect(vetor(l.direcao, env)).toEqual([0, 1, 0]);
  });

  it('máquina maq60: água fria (450, 650, 600) DN 20 e esgoto (150, 650, 900) DN 50', () => {
    const f = porId('fam_maquina_lavar_roupa');
    const env = ambiente(f, 'maq60');
    expect(numero('dP', env)).toBeCloseTo(330, 6);

    const fria = ligacao(f, 'agua_fria');
    expect(vetor(fria.posicao, env)).toEqual([450, 650, 600]);
    expect(numero(fria.diametro ?? '0', env)).toBe(20);
    expect([fria.dominio, fria.sistema, fria.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);

    const esgoto = ligacao(f, 'esgoto');
    expect(vetor(esgoto.posicao, env)).toEqual([150, 650, 900]);
    expect(numero(esgoto.diametro ?? '0', env)).toBe(50);
    expect([esgoto.dominio, esgoto.sistema, esgoto.fluxo]).toEqual(['esgoto', 'Esgoto primário', 'saida']);

    for (const l of f.ligacoes ?? []) expect(vetor(l.direcao, env)).toEqual([0, 1, 0]);
  });
});
