import { describe, expect, it } from 'vitest';
import { categoriaDoElemento } from '../../graphics.ts';
import { createEmptyProject } from '../../defaults.ts';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Peca, Valor } from '../tipos.ts';
import type { Ponto3 } from '../tiposCorpo.ts';
import type { Ligacao } from '../tiposLigacao.ts';
import { validarFamilia } from '../validar.ts';
import { BIBLIOTECA_MEP } from './index.ts';
import { EQUIPAMENTOS_HIDRO } from './equipamentosHidro.ts';

/*
 * Ficha M43: bomba centrífuga, hidrômetro e aquecedor a gás de passagem. Este teste fica no modelo (sem o motor): confere a
 * validação, o cadastro na biblioteca MEP, as fórmulas, as peças sólidas, as pontas de cada tipo (posição, direção, DN,
 * domínio e sistema) e a disciplina da família. Os números são os da ficha, escritos de forma literal.
 */

type V = readonly [number, number, number];

const IDS = ['fam_bomba_centrifuga', 'fam_hidrometro', 'fam_aquecedor_gas_passagem'];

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
  const f = EQUIPAMENTOS_HIDRO.find((x) => x.id === id);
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

describe('equipamentos hidráulicos (ficha M43): cadastro', () => {
  it('são 3 famílias com os ids da ficha, nesta ordem', () => {
    expect(EQUIPAMENTOS_HIDRO.map((f) => f.id)).toEqual(IDS);
  });

  it('as 3 estão registradas em BIBLIOTECA_MEP', () => {
    const ids = new Set(BIBLIOTECA_MEP.map((f) => f.id));
    for (const f of EQUIPAMENTOS_HIDRO) expect(ids.has(f.id), f.id).toBe(true);
  });

  for (const f of EQUIPAMENTOS_HIDRO) {
    it(`${f.id}: valida sem erro, categoria equipamento e disciplina hidrossanitária`, () => {
      expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);
      expect(f.categoria).toBe('equipamento');
      expect(f.disciplina).toBe('hidrossanitario');
      expect(f.hospedagem).toBe('nivel');
      expect((f.ligacoes ?? []).length).toBeGreaterThan(0);
    });

    it(`${f.id}: toda ligação tem sistema preenchido e DN positivo`, () => {
      for (const tipo of f.tipos) {
        const env = ambiente(f, tipo.id);
        for (const l of f.ligacoes ?? []) {
          expect(typeof l.sistema === 'string' && l.sistema !== '', `${f.id}.${l.id}: sistema`).toBe(true);
          expect(numero(l.diametro ?? '0', env), `${f.id}/${tipo.id}.${l.id}: DN`).toBeGreaterThan(0);
        }
      }
    });

    it(`${f.id}: aparece em Hidrossanitário (categoria gráfica de instalação hidráulica)`, () => {
      const projeto = createEmptyProject('Equipamentos hidráulicos');
      projeto.componentFamilies = Object.fromEntries(EQUIPAMENTOS_HIDRO.map((x) => [x.id, structuredClone(x)]));
      expect(categoriaDoElemento({ kind: 'component', familyId: f.id }, projeto)).toBe('plumbingFixture');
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

describe('equipamentos hidráulicos (ficha M43): por tipo', () => {
  for (const f of EQUIPAMENTOS_HIDRO) {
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
          expect(volumeDaPeca(peca, env), `${f.id}/${tipo.id}.${peca.id}: volume`).toBeGreaterThan(0);
        }
      });
    }
  }
});

describe('equipamentos hidráulicos (ficha M43): números da ficha', () => {
  it('bomba cv05: sucção em (0, 100, 117,5) DN 32 e recalque em (80, 100, 205) DN 25', () => {
    const f = porId('fam_bomba_centrifuga');
    const env = ambiente(f, 'cv05');

    // A fórmula da ficha é 30 + (A − 30) × 0,35: com A = 280, z = 117,5 (o critério da ficha traz 128,5).
    const succao = ligacao(f, 'succao');
    expect(vetor(succao.posicao, env)).toEqual([0, 100, 117.5]);
    expect(numero(succao.diametro ?? '0', env)).toBe(32);
    expect([succao.dominio, succao.sistema, succao.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);
    expect(vetor(succao.direcao, env)).toEqual([-1, 0, 0]);

    const recalque = ligacao(f, 'recalque');
    expect(vetor(recalque.posicao, env)).toEqual([80, 100, 205]);
    expect(numero(recalque.diametro ?? '0', env)).toBe(25);
    expect([recalque.dominio, recalque.sistema, recalque.fluxo]).toEqual(['agua_fria', 'Água fria', 'saida']);
    expect(vetor(recalque.direcao, env)).toEqual([0, 0, 1]);
  });

  it('bomba cv1: sucção DN 40 e recalque DN 32, na mesma geometria', () => {
    const f = porId('fam_bomba_centrifuga');
    const env = ambiente(f, 'cv1');
    expect(numero(ligacao(f, 'succao').diametro ?? '0', env)).toBe(40);
    expect(numero(ligacao(f, 'recalque').diametro ?? '0', env)).toBe(32);
    expect(vetor(ligacao(f, 'succao').posicao, env)).toEqual([0, 110, 131.5]);
    expect(vetor(ligacao(f, 'recalque').posicao, env)).toEqual([96, 110, 233]);
  });

  it('hidrômetro dn20: entrada em (0, 45, 45) e saída em (165, 45, 45), DN 20 em água fria', () => {
    const f = porId('fam_hidrometro');
    const env = ambiente(f, 'dn20');

    const a = ligacao(f, 'a');
    expect(vetor(a.posicao, env)).toEqual([0, 45, 45]);
    expect(numero(a.diametro ?? '0', env)).toBe(20);
    expect([a.dominio, a.sistema, a.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);
    expect(vetor(a.direcao, env)).toEqual([-1, 0, 0]);

    const b = ligacao(f, 'b');
    expect(vetor(b.posicao, env)).toEqual([165, 45, 45]);
    expect(numero(b.diametro ?? '0', env)).toBe(20);
    expect([b.dominio, b.sistema, b.fluxo]).toEqual(['agua_fria', 'Água fria', 'saida']);
    expect(vetor(b.direcao, env)).toEqual([1, 0, 0]);
  });

  it('aquecedor l15: água fria (66, 95, 0), água quente (165, 95, 0) e gás (264, 95, 0), na base', () => {
    const f = porId('fam_aquecedor_gas_passagem');
    const env = ambiente(f, 'l15');

    const fria = ligacao(f, 'agua_fria');
    expect(vetor(fria.posicao, env)).toEqual([66, 95, 0]);
    expect(numero(fria.diametro ?? '0', env)).toBe(20);
    expect([fria.dominio, fria.sistema, fria.fluxo]).toEqual(['agua_fria', 'Água fria', 'entrada']);

    const quente = ligacao(f, 'agua_quente');
    expect(vetor(quente.posicao, env)).toEqual([165, 95, 0]);
    expect(numero(quente.diametro ?? '0', env)).toBe(22);
    expect([quente.dominio, quente.sistema, quente.fluxo]).toEqual(['agua_quente', 'Água quente', 'saida']);

    const gas = ligacao(f, 'gas');
    expect(vetor(gas.posicao, env)).toEqual([264, 95, 0]);
    expect(numero(gas.diametro ?? '0', env)).toBe(15);
    expect([gas.dominio, gas.sistema, gas.fluxo]).toEqual(['gas', 'Gás', 'entrada']);

    for (const l of f.ligacoes ?? []) {
      expect(vetor(l.direcao, env)).toEqual([0, 0, -1]);
      expect(vetor(l.posicao, env)[2]).toBe(0);
    }
    expect(new Set([fria.dominio, quente.dominio, gas.dominio]).size).toBe(3);
  });

  it('as classes IFC declaradas são IFCPUMP, IFCFLOWMETER e IFCBOILER', () => {
    expect(EQUIPAMENTOS_HIDRO.map((f) => f.ifc?.classe)).toEqual(['IFCPUMP', 'IFCFLOWMETER', 'IFCBOILER']);
  });

  it('cada tipo-escopo numérico declara o padrão do tipo padrão da família', () => {
    const bomba = porId('fam_bomba_centrifuga');
    expect(bomba.tipos.map((t) => [t.valores['DNs'], t.valores['DNr'], t.valores['cv']])).toEqual([
      [32, 25, 0.5],
      [40, 32, 1],
    ]);
    const hidrometro = porId('fam_hidrometro');
    expect(hidrometro.tipos.map((t) => t.valores['DN'])).toEqual([20, 25]);
    const aquecedor = porId('fam_aquecedor_gas_passagem');
    expect(aquecedor.tipos.map((t) => t.valores['vazao'])).toEqual([15, 25]);
  });

  it('a chaminé do aquecedor sai do topo do corpo (z = A) e a altura total é A + 120', () => {
    const f = porId('fam_aquecedor_gas_passagem');
    for (const tipo of f.tipos) {
      const env = ambiente(f, tipo.id);
      const chamine = f.pecas.find((p) => p.id === 'chamine');
      if (!chamine) throw new Error('chaminé ausente');
      expect(numero(chamine.origem[2] ?? '0', env)).toBe(numero('A', env));
      expect(numero(chamine.espessura, env)).toBe(120);
      expect(proximo(numero('A', env), Number(tipo.valores['A']))).toBe(true);
    }
  });
});
