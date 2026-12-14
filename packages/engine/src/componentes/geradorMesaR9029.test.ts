import { familiaDaBiblioteca, type Familia, type Valor } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { malhaDosCorpos } from './corposMalha.ts';
import { resolverFamilia } from './resolver.ts';

/* Rodada 9 do gerador de mesa (0.2.9): cavalete com pés perfilados, torneada de fazenda, pedestal em sabre e borboleta
 * de abas. Testes NOVOS; os da rodada anterior (geradorMesa029.test.ts) não foram alterados. Cada opção nova é um corpo
 * declarado repetido (`repetir`), e o índice `indice` (1 a n) separa as cópias. */

const biblioteca = (id: string): Familia | undefined => familiaDaBiblioteca(id);
const FAM = familiaDaBiblioteca('fam_gerador_mesa')!;

function resolver(tipo: string | undefined, valores: Record<string, Valor> = {}): ReturnType<typeof resolverFamilia> {
  const r = resolverFamilia(FAM, { ...(tipo === undefined ? {} : { tipoId: tipo }), valores, biblioteca });
  expect(r.erros).toEqual([]);
  return r;
}

interface Caixa { min: number[]; max: number[] }
type Filtro = (id: string, indice: number) => boolean;

/** Caixa envolvente das cópias que passam no filtro; `zMin`/`zMax` recortam por vértice (fatia horizontal). */
function caixa(r: ReturnType<typeof resolverFamilia>, filtro: Filtro, zMin = -Infinity, zMax = Infinity): Caixa {
  const corpos = (r.corpos ?? []).filter((c) => filtro(c.id, c.indice ?? 1));
  expect(corpos.length).toBeGreaterThan(0);
  const m = malhaDosCorpos(corpos).solidas;
  const c: Caixa = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  for (let v = 0; v < m.positions.length / 3; v++) {
    const z = m.positions[v * 3 + 2]!;
    if (z < zMin || z > zMax) continue;
    for (let a = 0; a < 3; a++) {
      c.min[a] = Math.min(c.min[a]!, m.positions[v * 3 + a]!);
      c.max[a] = Math.max(c.max[a]!, m.positions[v * 3 + a]!);
    }
  }
  return c;
}

const ids = (r: ReturnType<typeof resolverFamilia>): string[] => [...new Set((r.corpos ?? []).map((c) => c.id))];
const copias = (r: ReturnType<typeof resolverFamilia>, id: string): number => (r.corpos ?? []).filter((c) => c.id === id).length;
const materiais = (r: ReturnType<typeof resolverFamilia>, filtro: (id: string) => boolean): string[] =>
  [...new Set((r.corpos ?? []).filter((c) => filtro(c.id)).map((c) => c.material ?? ''))];
const nomeId = (id: string): Filtro => (x, _i) => x === id;

describe('mesa r9: opções novas estão na lista de cada parâmetro', () => {
  const opcoesDe = (id: string): string[] => FAM.parametros.find((p) => p.id === id)!.opcoes!.map((o) => String(o.valor));
  it('cavalete perfilado, pernas de fazenda, pedestal em sabre e abas rebatíveis', () => {
    expect(opcoesDe('formaCavalete')).toContain('perfilado');
    expect(opcoesDe('pernas')).toContain('fazenda');
    expect(opcoesDe('pePedestal')).toContain('sabre');
    expect(opcoesDe('extensivel')).toContain('abas');
  });
  it('a família continua abaixo do limite de corpos declarados (256)', () => {
    expect(FAM.corpos!.length).toBeLessThanOrEqual(256);
  });
});

describe('mesa r9: cavalete com pés perfilados', () => {
  // Cavalete sem saia: espessura do tampo de 48 mm, então hB = 702 mm e o topo do pé fica em hB - 70 = 632 mm.
  const r = resolver('jantar_cavalete_perfilado');
  it('usa só os pés perfilados: sem pé em I, em A ou em X e sem a sapata reta', () => {
    const l = ids(r);
    expect(l).toContain('perfilado');
    expect(copias(r, 'perfilado')).toBe(2);
    expect(l).not.toContain('posteI1');
    expect(l).not.toContain('posteA1a');
    expect(l).not.toContain('posteX1a');
    expect(l).not.toContain('sapataCav1');
  });
  it('dimensões: a tábua tem 80 mm no eixo x e vai do chão até o topo (hB - 70)', () => {
    const pe = caixa(r, (x, i) => x === 'perfilado' && i === 1);
    expect(pe.max[0]! - pe.min[0]!).toBeCloseTo(0.08, 3);
    expect(pe.min[2]!).toBeCloseTo(0, 3);
    expect(pe.max[2]!).toBeCloseTo(0.702 - 0.07, 3);
  });
  it('as duas cópias ficam nos dois cavaletes (x do bx + 100 e do L - bx - 100), sem cruzar o centro', () => {
    const e1 = caixa(r, (x, i) => x === 'perfilado' && i === 1);
    const e2 = caixa(r, (x, i) => x === 'perfilado' && i === 2);
    expect(e1.max[0]!).toBeLessThan(1.1);
    expect(e2.min[0]!).toBeGreaterThan(1.1);
  });
  it('o recorte é côncavo: a fatia no meio da altura é mais estreita que a fatia da sapata', () => {
    const sapata = caixa(r, (x, i) => x === 'perfilado' && i === 1, 0, 0.01);
    const meio = caixa(r, (x, i) => x === 'perfilado' && i === 1, 0.3, 0.31);
    expect(sapata.max[1]! - sapata.min[1]!).toBeGreaterThan(0.5);
    expect(meio.max[1]! - meio.min[1]!).toBeLessThan(sapata.max[1]! - sapata.min[1]! - 0.1);
  });
  it('sem interpenetração com o tampo: os pés ficam abaixo do tampo e a cabeça repousa no topo do pé', () => {
    const tudo = caixa(r, (x) => x === 'perfilado');
    expect(tudo.min[1]!).toBeGreaterThanOrEqual(-1e-6);
    expect(tudo.max[1]!).toBeLessThanOrEqual(0.95 + 1e-6);
    expect(tudo.max[2]!).toBeLessThanOrEqual(0.702 - 0.07 + 1e-6);
    const cabeca = caixa(r, (x) => x === 'cabecaCav1');
    expect(cabeca.min[2]!).toBeCloseTo(0.702 - 0.07, 3);
  });
  it('material por peça: pés e cabeçote na madeira das pernas', () => {
    expect(materiais(r, (x) => x === 'perfilado')).toEqual(['comp_nogueira']);
    expect(materiais(r, (x) => x === 'cabecaCav1')).toEqual(['comp_nogueira']);
  });
  it('nos cavaletes em I o pé perfilado não aparece', () => {
    const i = resolver('jantar_cavalete', { cunha: false });
    expect(ids(i)).not.toContain('perfilado');
  });
});

describe('mesa r9: perna torneada de fazenda', () => {
  const r = resolver('jantar_fazenda');
  it('as quatro pernas e os quatro blocos são cópias; as pernas retas e torneadas não aparecem', () => {
    expect(copias(r, 'pernaF')).toBe(4);
    expect(copias(r, 'blocoF')).toBe(4);
    expect(ids(r)).not.toContain('pernaR');
    expect(ids(r)).not.toContain('pernaT');
  });
  it('dimensões: diâmetro máximo (bojo) de 54 mm, dentro da perna de 60 mm; o pé termina no bloco do topo (hB - 90)', () => {
    const p = caixa(r, (x, i) => x === 'pernaF' && i === 1);
    expect(p.max[0]! - p.min[0]!).toBeCloseTo(0.054, 2);
    expect(p.max[0]! - p.min[0]!).toBeLessThanOrEqual(0.06 + 1e-6);
    expect(p.max[2]!).toBeCloseTo(0.71 - 0.09, 2);
    expect(p.min[2]!).toBeCloseTo(0, 3);
    const bloco = caixa(r, (x, i) => x === 'blocoF' && i === 1);
    expect(bloco.max[2]!).toBeCloseTo(0.71, 2);
    expect(bloco.min[2]!).toBeCloseTo(0.71 - 0.09, 2);
  });
  it('o bojo (42% da altura) é mais largo que o pescoço (66%), e o pé (base) é mais estreito que o bojo', () => {
    const bojo = caixa(r, (x, i) => x === 'pernaF' && i === 1, 0.71 * 0.42 - 0.005, 0.71 * 0.42 + 0.005);
    const pescoco = caixa(r, (x, i) => x === 'pernaF' && i === 1, 0.71 * 0.66 - 0.005, 0.71 * 0.66 + 0.005);
    const pe = caixa(r, (x, i) => x === 'pernaF' && i === 1, 0, 0.001);
    expect(bojo.max[0]! - bojo.min[0]!).toBeGreaterThan(pescoco.max[0]! - pescoco.min[0]! + 0.01);
    expect(pe.max[0]! - pe.min[0]!).toBeLessThan(bojo.max[0]! - bojo.min[0]!);
  });
  it('as quatro pernas ficam nos cantos (uma em cada quadrante do tampo)', () => {
    const cantos: Array<[number, number]> = [[0, 0], [1, 0], [0, 1], [1, 1]];
    for (let k = 1; k <= 4; k++) {
      const c = caixa(r, (x, i) => x === 'pernaF' && i === k);
      const cx = c.min[0]! < 1 ? 0 : 1;
      const cy = c.min[1]! < 0.47 ? 0 : 1;
      expect(cantos.some(([a, b]) => a === cx && b === cy)).toBe(true);
    }
  });
  it('material: as pernas e os blocos na madeira das pernas (acabPes); o avental na madeira da saia', () => {
    expect(materiais(r, (x) => x === 'pernaF' || x === 'blocoF')).toEqual(['comp_carvalho']);
    expect(materiais(r, (x) => x.startsWith('avental'))).toEqual(['comp_carvalho']);
  });
  it('as pernas de fazenda não existem fora de "pernas == fazenda"', () => {
    expect(ids(resolver('mesa_jantar'))).not.toContain('pernaF');
  });
});

describe('mesa r9: pedestal em sabre', () => {
  const r = resolver('pedestal_sabre');
  it('quatro braços (cópias de um pé só) com a coluna e o prato; sem pé de disco', () => {
    expect(copias(r, 'peSabre')).toBe(4);
    expect(ids(r)).toEqual(expect.arrayContaining(['colunaVaso', 'pratoApoio']));
    expect(ids(r)).not.toContain('colunaCil');
    expect(ids(r)).not.toContain('peDisco');
  });
  it('cada pé toca o chão (z mínimo ≈ 0) e nasce encostado na coluna (base dentro do raio de 132 mm)', () => {
    for (let k = 1; k <= 4; k++) {
      const pe = caixa(r, (x, i) => x === 'peSabre' && i === k);
      expect(pe.min[2]!).toBeGreaterThanOrEqual(-1e-6);
      expect(pe.min[2]!).toBeLessThan(0.002);
      // Ponto da base do pé mais perto do eixo da coluna (centro do tampo).
      const dx = Math.max(0, Math.min(Math.abs(pe.min[0]! - 0.6), Math.abs(pe.max[0]! - 0.6)));
      const dy = Math.max(0, Math.min(Math.abs(pe.min[1]! - 0.6), Math.abs(pe.max[1]! - 0.6)));
      expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(0.132 + 1e-6);
    }
  });
  it('a coluna em vaso tem o diâmetro do pedestal (264 mm) e começa na base (45 mm)', () => {
    const c = caixa(r, (x) => x === 'colunaVaso');
    expect(c.max[0]! - c.min[0]!).toBeCloseTo(0.264, 2);
    expect(c.min[2]!).toBeCloseTo(0.045, 3);
  });
  it('os pés saem da base da coluna (até 45 mm) e não chegam perto do tampo', () => {
    const pes = caixa(r, nomeId('peSabre'));
    expect(pes.max[2]!).toBeLessThanOrEqual(0.045 + 0.02);
    expect(pes.max[2]!).toBeLessThan(0.7);
  });
  it('dimensões: a ponta fica a 0,36 × o menor lado do centro, mais a meia largura do pé', () => {
    const pes = caixa(r, nomeId('peSabre'));
    const alcance = 0.36 * 1.2 + 0.017 + 0.002;
    expect(pes.max[0]! - 0.6).toBeLessThanOrEqual(alcance);
    expect(0.6 - pes.min[0]!).toBeLessThanOrEqual(alcance);
    expect(pes.max[1]! - 0.6).toBeLessThanOrEqual(alcance);
    expect(0.6 - pes.min[1]!).toBeLessThanOrEqual(alcance);
  });
  it('cada braço fica no seu quadrante (45°, 135°, 225°, 315°, com a curva), sem cruzar o vizinho', () => {
    const sinais: Array<[number, number]> = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let k = 1; k <= 4; k++) {
      const c = caixa(r, (x, i) => x === 'peSabre' && i === k);
      const [sx, sy] = sinais[k - 1]!;
      if (sx > 0) expect(c.min[0]!).toBeGreaterThanOrEqual(0.6 - 0.02); else expect(c.max[0]!).toBeLessThanOrEqual(0.6 + 0.02);
      if (sy > 0) expect(c.min[1]!).toBeGreaterThanOrEqual(0.6 - 0.02); else expect(c.max[1]!).toBeLessThanOrEqual(0.6 + 0.02);
    }
  });
  it('material: os pés na mesma cor de pés do pedestal (acabPes)', () => {
    expect(materiais(r, nomeId('peSabre') as unknown as (id: string) => boolean)).toEqual(['comp_aco_preto_fosco']);
  });
  it('a opção cruz continua sem pé em sabre', () => {
    const cruz = resolver('pedestal_sabre', { pePedestal: 'cruz' });
    expect(ids(cruz)).not.toContain('peSabre');
    expect(ids(cruz)).toContain('peCruz1');
  });
});

describe('mesa r9: borboleta de abas rebatíveis', () => {
  const aberta = resolver('extensivel_abas');
  const fechada = resolver('extensivel_abas', { aberta: false });
  it('aberta: uma aba em cada lado longo, com suporte e dobradiça (duas cópias de cada)', () => {
    expect(copias(aberta, 'abaLateral')).toBe(2);
    expect(copias(aberta, 'suporteAba')).toBe(2);
    expect(copias(aberta, 'dobradicaAba')).toBe(2);
  });
  it('aberta: a largura total é P + extensão (0,9 + 0,5 m com o tipo de exemplo)', () => {
    const total = caixa(aberta, (x) => x === 'tampoRetCorpo' || x === 'abaLateral');
    expect(total.max[1]! - total.min[1]!).toBeCloseTo(0.9 + 0.5, 2);
    expect(total.max[1]!).toBeCloseTo(0.9 + 0.25, 2);
  });
  it('fechada: as abas pendem ao longo da face, sem suporte; a largura é a do tampo mais a espessura', () => {
    expect(copias(fechada, 'abaLateral')).toBe(2);
    expect(ids(fechada)).not.toContain('suporteAba');
    const pendida = caixa(fechada, (x, i) => x === 'abaLateral' && i === 1);
    expect(pendida.max[2]!).toBeCloseTo(0.75, 2);
    expect(pendida.min[2]!).toBeCloseTo(0.75 - 0.25, 2);
    const total = caixa(fechada, (x) => x === 'tampoRetCorpo' || x === 'abaLateral');
    // Fita de 40 mm (espessura do tampo maciço) pendida em cada lado: 0,9 + 2 × 0,04.
    expect(total.max[1]! - total.min[1]!).toBeCloseTo(0.9 + 2 * 0.04, 2);
  });
  it('o suporte vai do travessão da saia à face de baixo da aba (altura certa)', () => {
    const s = caixa(aberta, nomeId('suporteAba'));
    expect(s.max[2]!).toBeLessThanOrEqual(0.75 + 1e-6);
    // A barra tem 30 mm de largura e está inclinada: a caixa envolvente desce um pouco abaixo do ponto de apoio (hB - hAv / 2).
    expect(s.min[2]!).toBeGreaterThan(0.75 - 0.12 - 1e-6);
  });
  it('sem suporte quando a base não é de saia (cavalete)', () => {
    const cav = resolver('extensivel_abas', { base: 'cavalete', formaCavalete: 'I', cunha: false });
    expect(ids(cav)).toContain('abaLateral');
    expect(ids(cav)).not.toContain('suporteAba');
  });
  it('só vale para madeira ou lâmina: com pedra o aviso acende e as abas não aparecem', () => {
    const p = resolver('extensivel_abas', { tampo: 'pedra', espPedra: 25 });
    expect(ids(p)).not.toContain('abaLateral');
    expect(Number((p.env as Record<string, unknown>).avisoAbas)).toBe(1);
    expect(Number((aberta.env as Record<string, unknown>).avisoAbas)).toBe(0);
  });
  it('materiais por parte: abas na madeira do tampo; suporte e dobradiças em metal', () => {
    expect(materiais(aberta, nomeId('abaLateral') as unknown as (id: string) => boolean)).toEqual(['comp_carvalho']);
    expect(materiais(aberta, (x) => x === 'suporteAba' || x === 'dobradicaAba')).toEqual(['comp_aco_preto_fosco']);
  });
});
