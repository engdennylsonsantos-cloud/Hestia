import { createEmptyProject, FAMILIA_ARMARIO, type Component, type Familia, type Ligacao, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { dimensionamentoHidraulicoDoProjeto } from './dimensionamentoHidraulico.ts';
import { unidadeDescargaDe, pesoDe } from './dimensionamentoHidraulicoTipos.ts';

/*
 * Dimensionamento hidráulico simplificado (frente c-dimens). Os projetos são montados à mão, pequenos e literais: as cargas
 * esperadas (UD e peso) e os diâmetros são números da tabela padrão, nunca calculados pelo código testado.
 */

const BASE = createEmptyProject('t');

/** Família de tubo com duas portas ao longo de X (a em 0 e b em L mm), com o parâmetro DN da lista dada. */
function familiaTubo(id: string, dominio: Ligacao['dominio'], bitolas: number[], dzMm = 0, categoria: Familia['categoria'] = 'tubulacao'): Familia {
  const base = { dominio, secao: 'redonda' as const, diametro: String(Math.max(...bitolas)) };
  return {
    ...structuredClone(FAMILIA_ARMARIO),
    id,
    nome: id,
    categoria,
    pecas: [], ferragens: [], conectores: [], planos: [], escolhas: [], corpos: [], aninhados: [],
    parametros: [{ id: 'DN', nome: 'Diâmetro nominal', tipo: 'enum', escopo: 'tipo', padrao: bitolas[0] ?? 50, opcoes: bitolas.map((dn) => ({ valor: dn, rotulo: `DN ${dn}` })) }],
    ligacoes: [
      { id: 'a', nome: 'A', ...base, posicao: ['0', '0', '0'], direcao: ['-1', '0', '0'], fluxo: 'ambos' },
      { id: 'b', nome: 'B', ...base, posicao: ['1000', '0', String(dzMm)], direcao: ['1', '0', '0'], fluxo: 'ambos' },
    ],
    tipos: [],
    tipoPadrao: undefined,
  };
}

/** Família de aparelho com uma porta de saída (esgoto) ou de entrada (água) na origem. */
function familiaAparelho(id: string, nome: string, dominio: Ligacao['dominio'], fluxo: Ligacao['fluxo'], diametro: string): Familia {
  return {
    ...structuredClone(FAMILIA_ARMARIO),
    id,
    nome,
    categoria: 'loucas',
    pecas: [], ferragens: [], conectores: [], planos: [], escolhas: [], corpos: [], aninhados: [],
    parametros: [],
    ligacoes: [{ id: 'ponto', nome: 'Ponto', dominio, secao: 'redonda', diametro, posicao: ['0', '0', '0'], direcao: ['-1', '0', '0'], fluxo }],
    tipos: [],
    tipoPadrao: undefined,
  };
}

/** Família de passagem com três portas (a, b, c) no mesmo ponto. */
function familiaJuncao(id: string, dominio: Ligacao['dominio']): Familia {
  const base = { dominio, secao: 'redonda' as const, diametro: '50' };
  const porta = (p: string): Ligacao => ({ id: p, nome: p, ...base, posicao: ['0', '0', '0'], direcao: ['0', '1', '0'], fluxo: 'ambos' });
  return {
    ...structuredClone(FAMILIA_ARMARIO),
    id,
    nome: id,
    categoria: 'conexao_tubo',
    pecas: [], ferragens: [], conectores: [], planos: [], escolhas: [], corpos: [], aninhados: [],
    parametros: [],
    ligacoes: [porta('a'), porta('b'), porta('c')],
    tipos: [],
    tipoPadrao: undefined,
  };
}

function inst(id: string, x: number, y: number, z: number, familyId: string, values: Record<string, number> = {}, ligacoes?: Component['ligacoes']): Component {
  return { id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x, y, z, rotation: 0, mirrored: false, mark: '', values, ...(ligacoes ? { ligacoes } : {}) };
}

function projeto(instancias: Component[], familias: Familia[], notasProjeto?: Project['notasProjeto']): Project {
  return {
    ...BASE,
    ...(notasProjeto ? { notasProjeto } : {}),
    componentFamilies: Object.fromEntries(familias.map((f) => [f.id, f])),
    elements: Object.fromEntries(instancias.map((c) => [c.id, c])),
  };
}

/** Liga `a.la` com `b.lb` nos dois lados e devolve as instâncias prontas. */
function ligar(a: Component, la: string, b: Component, lb: string): [Component, Component] {
  const na = { ...a, ligacoes: { ...(a.ligacoes ?? {}), [la]: { componenteId: b.id, ligacaoId: lb } } };
  const nb = { ...b, ligacoes: { ...(b.ligacoes ?? {}), [lb]: { componenteId: a.id, ligacaoId: la } } };
  return [na, nb];
}

/** Rede de esgoto: vaso → t1 → junção → t2 → prumada, com o lavatório no ramal t3. */
function redeEsgoto(): Project {
  const vaso = inst('vaso', 0, 0, 0, 'fam_vaso_sanitario');
  const lav = inst('lav', 0, 1, 0, 'fam_lavatorio');
  const t1 = inst('t1', 0, 0, 0, 'tubo_esgoto', { DN: 40, L: 1000 });
  const t3 = inst('t3', 0, 1, 0, 'tubo_esgoto', { DN: 40, L: 1000 });
  const junta = inst('j', 1, 0, 0, 'junta_esgoto');
  const t2 = inst('t2', 1, 0, 0, 'tubo_esgoto', { DN: 40, L: 1000 });
  const saida = inst('saida', 2, 0, 0, 'fam_prumada_esgoto');
  const pares: [Component, string, Component, string][] = [
    [vaso, 'ponto', t1, 'a'],
    [t1, 'b', junta, 'a'],
    [junta, 'b', t2, 'a'],
    [t2, 'b', saida, 'ponto'],
    [lav, 'ponto', t3, 'a'],
    [t3, 'b', junta, 'c'],
  ];
  const mapa = new Map<string, Component>([[vaso.id, vaso], [lav.id, lav], [t1.id, t1], [t3.id, t3], [junta.id, junta], [t2.id, t2], [saida.id, saida]]);
  for (const [a, la, b, lb] of pares) {
    const [na, nb] = ligar(mapa.get(a.id) as Component, la, mapa.get(b.id) as Component, lb);
    mapa.set(na.id, na);
    mapa.set(nb.id, nb);
  }
  const familias = [
    familiaAparelho('fam_vaso_sanitario', 'Vaso sanitário', 'esgoto', 'saida', '100'),
    familiaAparelho('fam_lavatorio', 'Lavatório', 'esgoto', 'saida', '40'),
    familiaTubo('tubo_esgoto', 'esgoto', [40, 50, 75, 100, 150], -20),
    familiaJuncao('junta_esgoto', 'esgoto'),
    { ...familiaAparelho('fam_prumada_esgoto', 'Prumada de esgoto', 'esgoto', 'entrada', '100'), categoria: 'terminal_hidraulico' as const },
  ];
  return projeto([...mapa.values()], familias);
}

/** Rede de água: caixa d'água → t1 → t2 → pia. */
function redeAgua(notas?: Project['notasProjeto']): Project {
  const caixa = inst('caixa', 0, 0, 0, 'fam_caixa_dagua');
  const t1 = inst('t1', 0, 0, 0, 'tubo_agua', { DN: 15, L: 1000 });
  const t2 = inst('t2', 1, 0, 0, 'tubo_agua', { DN: 15, L: 1000 });
  const pia = inst('pia', 2, 0, 0, 'fam_pia_cozinha');
  const pares: [Component, string, Component, string][] = [
    [caixa, 'ponto', t1, 'a'],
    [t1, 'b', t2, 'a'],
    [t2, 'b', pia, 'ponto'],
  ];
  const mapa = new Map<string, Component>([[caixa.id, caixa], [t1.id, t1], [t2.id, t2], [pia.id, pia]]);
  for (const [a, la, b, lb] of pares) {
    const [na, nb] = ligar(mapa.get(a.id) as Component, la, mapa.get(b.id) as Component, lb);
    mapa.set(na.id, na);
    mapa.set(nb.id, nb);
  }
  const familias = [
    { ...familiaAparelho('fam_caixa_dagua', 'Caixa d’água', 'agua_fria', 'saida', '25'), categoria: 'reservatorio' as const },
    familiaAparelho('fam_pia_cozinha', 'Pia de cozinha', 'agua_fria', 'entrada', '20'),
    familiaTubo('tubo_agua', 'agua_fria', [15, 20, 25, 32, 40], 0),
  ];
  return projeto([...mapa.values()], familias, notas);
}

describe('dimensionamento hidráulico: esgoto', () => {
  it('soma a UD acumulada de cada lado da rede e escolhe DN e declividade', () => {
    const r = dimensionamentoHidraulicoDoProjeto(redeEsgoto());
    expect(r.linhas.map((l) => [l.tuboId, l.dominio, l.acumulado])).toEqual([
      ['t1', 'esgoto', 6],
      ['t2', 'esgoto', 7],
      ['t3', 'esgoto', 1],
    ]);
    expect(r.linhas.find((l) => l.tuboId === 't2')?.dnCalculado).toBe(75);
    expect(r.linhas.find((l) => l.tuboId === 't1')?.dnCalculado).toBe(50);
    expect(r.linhas.find((l) => l.tuboId === 't3')?.dnCalculado).toBe(40);
    expect(r.linhas.find((l) => l.tuboId === 't1')?.declividadeAtual).toBeCloseTo(2, 9);
    expect(r.linhas.find((l) => l.tuboId === 't1')?.declividadeSugerida).toBe(2);
    expect(r.subdimensionados).toBe(2);
  });

  it('duas redes ainda não ligadas são dimensionadas separadamente', () => {
    const vasoA = inst('vaso_a', 0, 0, 0, 'fam_vaso_sanitario');
    const tuboA = inst('tubo_a', 0, 0, 0, 'tubo_esgoto', { DN: 40, L: 1000 });
    const vasoB = inst('vaso_b', 0, 2, 0, 'fam_vaso_sanitario');
    const tuboB = inst('tubo_b', 0, 2, 0, 'tubo_esgoto', { DN: 40, L: 1000 });
    const [a1, a2] = ligar(vasoA, 'ponto', tuboA, 'a');
    const [b1, b2] = ligar(vasoB, 'ponto', tuboB, 'a');
    const p = projeto([a1, a2, b1, b2], [familiaAparelho('fam_vaso_sanitario', 'Vaso sanitário', 'esgoto', 'saida', '100'), familiaTubo('tubo_esgoto', 'esgoto', [40, 50, 75], 0)]);
    const r = dimensionamentoHidraulicoDoProjeto(p);
    expect(r.linhas.map((l) => [l.tuboId, l.acumulado]).sort()).toEqual([['tubo_a', 6], ['tubo_b', 6]]);
  });

  it('a nota editada de UD do vaso vale sobre o padrão', () => {
    const p = redeEsgoto();
    p.notasProjeto = { 'hidro.ud.vaso': { valor: 10 } };
    const r = dimensionamentoHidraulicoDoProjeto(p);
    expect(r.linhas.find((l) => l.tuboId === 't1')?.acumulado).toBe(10);
    expect(r.linhas.find((l) => l.tuboId === 't1')?.dnCalculado).toBe(75);
    expect(unidadeDescargaDe(p, 'vaso')).toBe(10);
  });

  it('DN atual igual ou maior que o calculado não é subdimensionado', () => {
    const p = redeEsgoto();
    const e = p.elements['t1'];
    if (e?.kind === 'component') p.elements['t1'] = { ...e, values: { ...e.values, DN: 75 } };
    const r = dimensionamentoHidraulicoDoProjeto(p);
    expect(r.linhas.find((l) => l.tuboId === 't1')?.subdimensionado).toBe(false);
  });
});

describe('dimensionamento hidráulico: água', () => {
  it('vazão por peso, velocidade e DN mínimo por trecho', () => {
    const r = dimensionamentoHidraulicoDoProjeto(redeAgua());
    const t1 = r.linhas.find((l) => l.tuboId === 't1');
    expect(t1?.dominio).toBe('agua_fria');
    expect(t1?.acumulado).toBe(0.7);
    expect(t1?.vazaoLps).toBeCloseTo(0.3 * Math.sqrt(0.7), 9);
    expect(t1?.velocidadeMs).toBeCloseTo(0.3 * Math.sqrt(0.7) / 1000 / (Math.PI * (15 / 2000) ** 2), 9);
    expect(t1?.dnCalculado).toBe(20);
    expect(t1?.subdimensionado).toBe(true);
    expect(pesoDe(redeAgua(), 'pia')).toBe(0.7);
  });

  it('velocidade acima do máximo marca a linha mesmo antes da troca de DN', () => {
    const p = redeAgua({ 'hidro.peso.pia': { valor: 100 } });
    const t1 = dimensionamentoHidraulicoDoProjeto(p).linhas.find((l) => l.tuboId === 't1');
    expect(t1?.status).toBe('velocidade');
    expect(t1?.dnCalculado).toBe(40);
    expect(t1?.subdimensionado).toBe(true);
  });

  it('projeto sem tubo hidráulico devolve lista vazia', () => {
    expect(dimensionamentoHidraulicoDoProjeto(BASE)).toEqual({ linhas: [], subdimensionados: 0 });
  });
});

