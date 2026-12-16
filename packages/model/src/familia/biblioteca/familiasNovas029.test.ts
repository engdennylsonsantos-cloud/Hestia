import { describe, expect, it } from 'vitest';
import { definicaoMaterialUnico } from '../../catalogoMateriaisUnico.ts';
import { tentar, type Env } from '../expressao.ts';
import type { Familia, Peca, Valor } from '../tipos.ts';
import { validarFamilia } from '../validar.ts';
import { ADEGAS } from './adegaClimatizada.ts';
import { BANHEIRAS } from './banhoBanheiras.ts';
import { DUCHAS } from './banhoDucha.ts';
import { BOX_BANHO } from './banhoBox.ts';
import { CHURRASQUEIRAS } from './gourmetChurrasqueira.ts';
import { ESPREGUICADEIRAS } from './externoEspreguicadeira.ts';
import { ESPREGUICADEIRAS_PRAINHA } from './externoEspreguicadeiraPrainha.ts';
import { CLOSET_ACESSORIOS } from './closetAcessorios.ts';
import { familiaDaBiblioteca } from './index.ts';
import { NOMES_FAMILIAS_NOVAS } from './novasNomes.ts';

/*
 * Famílias novas da biblioteca 0.2.9 (banho, área gourmet, externo, closet e adega). Para cada família: validação, parâmetros,
 * materiais da biblioteca única, pés no chão e um teste POR PEÇA (dentro da caixa em todos os tipos). Os limites da caixa são
 * escritos à mão por família, em `CAIXA`. Os puxadores podem sair da caixa para a frente (`saliente`).
 */

type Caixa = { x: [string, string]; y: [string, string]; z: [string, string] };

/** Caixa de cada família, como expressões (mm) sobre os parâmetros da própria família. */
const CAIXA: Record<string, Caixa> = {
  fam_banheira_embutir: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', 'A'] },
  fam_banheira_apoio: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', 'A'] },
  fam_ducha_teto: { x: ['0', 'L'], y: ['P - L', 'P'], z: ['hInst', 'hInst + A'] },
  fam_box_vidro: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', 'A'] },
  fam_churrasqueira_bancada: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', 'A'] },
  fam_espreguicadeira: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', '200'] },
  fam_espreguicadeira_prainha: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', '40'] },
  fam_closet_sapateira: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', 'A'] },
  fam_closet_cabideiro: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', 'A'] },
  fam_closet_gaveteiro: { x: ['0', 'L'], y: ['0', 'P'], z: ['0', 'A'] },
  fam_adega_sob_bancada: { x: ['0', 'L'], y: ['-30', 'P'], z: ['0', 'A'] },
  fam_adega_coluna: { x: ['0', 'L'], y: ['-30', 'P'], z: ['0', 'A'] },
};

/** Famílias com peça apoiada no piso: a menor cota de peça tem de ser zero. */
const NO_PISO = new Set(['fam_banheira_embutir', 'fam_banheira_apoio', 'fam_churrasqueira_bancada', 'fam_espreguicadeira', 'fam_espreguicadeira_prainha', 'fam_closet_sapateira', 'fam_closet_cabideiro', 'fam_closet_gaveteiro', 'fam_adega_sob_bancada', 'fam_adega_coluna']);

/** Peças que podem sair da caixa (puxadores projetam para a frente). */
const SALIENTE = new Set(['puxador']);

const TODAS: readonly Familia[] = [...BANHEIRAS, ...DUCHAS, ...BOX_BANHO, ...CHURRASQUEIRAS, ...ESPREGUICADEIRAS, ...ESPREGUICADEIRAS_PRAINHA, ...CLOSET_ACESSORIOS, ...ADEGAS];

/** Ambiente de um tipo: valores do tipo (ou padrão), e as fórmulas calculadas até estabilizar. */
function ambiente(f: Familia, tipoId: string): Env {
  const tipo = f.tipos.find((t) => t.id === tipoId);
  const env: Record<string, Valor> = {};
  for (const p of f.parametros) env[p.id] = tipo?.valores[p.id] ?? p.padrao;
  // Chapa: `corpo.esp` vem do id da chapa (mdf18 → 18 mm), como no motor.
  for (const p of f.parametros) if (p.tipo === 'chapa') env[`${p.id}.esp`] = Number(/(\d+)$/.exec(String(env[p.id]))?.[1] ?? 18);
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

/** Ambientes de uma peça: um por índice `i` quando ela repete (`repetir`), senão o próprio ambiente. */
function ambientesDa(p: Peca, env: Env): Env[] {
  if (p.repetir === undefined) return [env];
  const n = numero(p.repetir, env);
  return Array.from({ length: n }, (_, k) => ({ ...env, i: k + 1, n }));
}

/** Extensão (mínimo e máximo) da peça nos três eixos, pela direção da espessura. */
function extensao(p: Peca, env: Env): { x: [number, number]; y: [number, number]; z: [number, number] } {
  const o = p.origem.map((s) => numero(s, env));
  const a = numero(p.tamanho[0] ?? '0', env);
  const b = numero(p.tamanho[1] ?? '0', env);
  const e = numero(p.espessura, env);
  const [ox = 0, oy = 0, oz = 0] = o;
  if (p.eixo === 'x') return { x: [ox, ox + e], y: [oy, oy + a], z: [oz, oz + b] };
  if (p.eixo === 'y') return { x: [ox, ox + a], y: [oy, oy + e], z: [oz, oz + b] };
  return { x: [ox, ox + a], y: [oy, oy + b], z: [oz, oz + e] };
}

const TOL = 0.5;

describe.each(TODAS.map((f) => [f.id, f] as const))('%s', (_id, f) => {
  it('valida sem erro', () => {
    const erros = validarFamilia(f).filter((p) => p.nivel === 'erro');
    expect(erros).toEqual([]);
  });

  it('tem nome em pt/en/es e está na biblioteca', () => {
    const n = NOMES_FAMILIAS_NOVAS[f.id];
    expect(n, f.id).toBeDefined();
    expect(n!.pt).toBe(f.nome);
    expect(n!.en.length).toBeGreaterThan(0);
    expect(n!.es.length).toBeGreaterThan(0);
    expect(familiaDaBiblioteca(f.id)?.id).toBe(f.id);
  });

  it('parâmetros: padrão dentro da faixa, tipos com valores válidos e tipoPadrao existente', () => {
    for (const p of f.parametros) {
      if (p.min !== undefined && typeof p.padrao === 'number') expect(p.padrao, `${f.id}.${p.id}`).toBeGreaterThanOrEqual(p.min);
      if (p.max !== undefined && typeof p.padrao === 'number') expect(p.padrao, `${f.id}.${p.id}`).toBeLessThanOrEqual(p.max);
    }
    expect(f.tipos.some((t) => t.id === f.tipoPadrao)).toBe(true);
    const ids = new Set(f.tipos.map((t) => t.id));
    expect(ids.size).toBe(f.tipos.length);
  });

  it('materiais de peças e corpos são da biblioteca única ou parâmetro de material', () => {
    const materiais = new Set(f.parametros.filter((p) => p.tipo === 'material' || p.tipo === 'chapa').map((p) => p.id));
    const usados = [...f.pecas.map((p) => p.material), ...(f.corpos ?? []).map((c) => c.material)];
    for (const m of usados) {
      if (m === undefined) continue;
      const ok = materiais.has(m) || definicaoMaterialUnico(m) !== undefined;
      expect(ok, `${f.id}: material ${m}`).toBe(true);
    }
    for (const p of f.parametros.filter((q) => q.tipo === 'material')) {
      expect(definicaoMaterialUnico(String(p.padrao)), `${f.id}.${p.id}`).toBeDefined();
    }
  });

  if (NO_PISO.has(f.id)) {
    it('pés no chão: a menor cota de peça é zero (todos os tipos)', () => {
      for (const t of f.tipos) {
        const env = ambiente(f, t.id);
        const minZ = Math.min(...f.pecas.flatMap((p) => ambientesDa(p, env).map((e) => extensao(p, e).z[0])));
        expect(Math.abs(minZ), `${f.id}/${t.id}`).toBeLessThan(TOL);
      }
    });
  }

  for (const p of f.pecas) {
    it(`peça ${p.id}: tamanho positivo e dentro da caixa em todos os tipos`, () => {
      const caixa = CAIXA[f.id];
      expect(caixa, `${f.id} sem caixa de teste`).toBeDefined();
      for (const t of f.tipos) {
        const env = ambiente(f, t.id);
        for (const penv of ambientesDa(p, env)) {
          const e = extensao(p, penv);
          const rotulo = `${t.id} ${p.id}${p.repetir ? ` #${penv['i']}` : ''}`;
          expect(e.x[1] - e.x[0], `${rotulo} x`).toBeGreaterThan(0);
          expect(e.y[1] - e.y[0], `${rotulo} y`).toBeGreaterThan(0);
          expect(e.z[1] - e.z[0], `${rotulo} z`).toBeGreaterThan(0);
          if (SALIENTE.has(p.id)) continue;
          const lim = (par: [string, string]): [number, number] => [numero(par[0], env) - TOL, numero(par[1], env) + TOL];
          const [x0, x1] = lim(caixa!.x);
          const [y0, y1] = lim(caixa!.y);
          const [z0, z1] = lim(caixa!.z);
          expect(e.x[0] >= x0 && e.x[1] <= x1, `${rotulo} x ${e.x}`).toBe(true);
          expect(e.y[0] >= y0 && e.y[1] <= y1, `${rotulo} y ${e.y}`).toBe(true);
          expect(e.z[0] >= z0 && e.z[1] <= z1, `${rotulo} z ${e.z}`).toBe(true);
        }
      }
    });
  }
});

describe('churrasqueira e espreguiçadeira (desenho 0.2.9): coifa, chaminé e articulação', () => {
  const churrasqueira = CHURRASQUEIRAS[0]!;
  const espreguicadeira = ESPREGUICADEIRAS[0]!;

  it('churrasqueira: o volume vai do piso ao teto (A) e a boca tem peitoril de 0,85 a 1,00 m em todos os tipos', () => {
    const corpos = new Map((churrasqueira.corpos ?? []).map((c) => [c.id, c] as const));
    for (const t of churrasqueira.tipos) {
      const env = ambiente(churrasqueira, t.id);
      const corpo = corpos.get('chamine')!;
      const forma = corpo.forma as { comprimento: string };
      const topo = numero(corpo.quadro.origem[2], env) + numero(forma.comprimento, env);
      expect(topo, t.id).toBeCloseTo(numero('A', env), 6);
      const peitoril = numero('peitoril', env);
      expect(peitoril, t.id).toBeGreaterThanOrEqual(850);
      expect(peitoril, t.id).toBeLessThanOrEqual(1000);
    }
  });

  it('churrasqueira: restrição de topo por nível, folga do furo e chapéu opcional estão declarados', () => {
    const param = (id: string) => churrasqueira.parametros.find((p) => p.id === id)!;
    expect(param('restricaoTopo').tipo).toBe('enum');
    expect(param('restricaoTopo').opcoes?.map((o) => o.valor)).toEqual(['alturaFixa', 'ateCobertura']);
    expect(param('restricaoTopo').padrao).toBe('ateCobertura');
    expect(param('acimaCobertura').padrao).toBe(600);
    expect(param('folgaFuro').padrao).toBe(20);
    expect(param('chapeu').tipo).toBe('booleano');
    expect(churrasqueira.restricaoTopo).toMatchObject({
      parametro: 'restricaoTopo',
      valorNivel: 'ateCobertura',
      alturaParametro: 'A',
      offsetParametro: 'acimaCobertura',
      offsetPadraoMm: 600,
    });
    expect(churrasqueira.aberturaVertical).toEqual({ folgaParametro: 'folgaFuro' });
    const chapeu = churrasqueira.pecas.find((p) => p.id === 'chapeu');
    expect(chapeu?.quando).toBe('chapeu');
  });

  it('espreguiçadeira: o encosto gira pelo ângulo do parâmetro e a almofada tem volume arredondado', () => {
    const almofada = (espreguicadeira.corpos ?? []).find((c) => c.id === 'almofada')!;
    expect(almofada.quadro.rotacao?.[0]).toBe('ang');
    expect(almofada.forma).toMatchObject({ tipo: 'extrusao', arredondarArestas: '30' });
  });

  it('espreguiçadeira: rodinhas são opcionais (só com o parâmetro ligado) e levantam os pés dianteiros', () => {
    const rodas = (espreguicadeira.corpos ?? []).filter((c) => c.quando === 'rodinhas');
    expect(rodas.length).toBe(2);
    const pe = espreguicadeira.pecas.find((p) => p.id === 'pernaDE')!;
    const desligado = ambiente(espreguicadeira, 'padrao');
    expect(numero(pe.origem[2]!, desligado)).toBe(0);
    const ligado: Env = { ...desligado, rodinhas: true };
    expect(numero(pe.origem[2]!, ligado)).toBe(50);
    expect(numero(pe.espessura, ligado)).toBe(70);
  });
});

describe('famílias novas 0.2.9: cadastro', () => {
  it('são 12 famílias com ids únicos e nomes i18n para todas', () => {
    const ids = TODAS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(12);
    expect(Object.keys(NOMES_FAMILIAS_NOVAS).sort()).toEqual([...ids].sort());
  });

  it('banheiras e ducha têm entrada de água fria e de água quente nas ligações', () => {
    for (const f of [...BANHEIRAS, ...DUCHAS]) {
      const dominios = new Set((f.ligacoes ?? []).map((l) => l.dominio));
      expect(dominios.has('agua_fria'), f.id).toBe(true);
      expect(dominios.has('agua_quente'), f.id).toBe(true);
    }
  });
});
