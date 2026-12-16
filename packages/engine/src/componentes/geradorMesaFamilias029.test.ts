import { familiaDaBiblioteca, FAMILIA_GERADOR_MESA, FAMILIA_GERADOR_MESA_ABAS, FAMILIA_GERADOR_MESA_PEDESTAL, GERADORES_MOVEIS, type Familia, type Valor } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { malhaDosCorpos } from './corposMalha.ts';
import { resolverFamilia } from './resolver.ts';

/* Mesa em famílias próprias (0.2.9): comum, pedestal e borboleta de abas. Testes NOVOS. */

const biblioteca = (id: string): Familia | undefined => familiaDaBiblioteca(id);
const resolver = (fam: Familia, tipo: string | undefined, valores: Record<string, Valor> = {}): ReturnType<typeof resolverFamilia> => {
  const r = resolverFamilia(fam, { ...(tipo === undefined ? {} : { tipoId: tipo }), valores, biblioteca });
  expect(r.erros, `${fam.id}/${tipo}`).toEqual([]);
  return r;
};

type V3 = [number, number, number];
interface Caixa { min: V3; max: V3 }
const caixaDe = (r: ReturnType<typeof resolverFamilia>, filtro: (id: string, i: number) => boolean): Caixa => {
  const corpos = (r.corpos ?? []).filter((c) => filtro(c.id, c.indice ?? 1));
  expect(corpos.length).toBeGreaterThan(0);
  const m = malhaDosCorpos(corpos).solidas;
  const c: Caixa = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  for (let v = 0; v < m.positions.length / 3; v++) for (let a = 0; a < 3; a++) {
    c.min[a] = Math.min(c.min[a]!, m.positions[v * 3 + a]! * 1000);
    c.max[a] = Math.max(c.max[a]!, m.positions[v * 3 + a]! * 1000);
  }
  return c;
};
const sobrepoe = (a: Caixa, b: Caixa): boolean => ([0, 1, 2] as const).every((k) => a.min[k] < b.max[k] - 0.5 && b.min[k] < a.max[k] - 0.5);

describe('mesa em famílias próprias: contrato', () => {
  const trio = [FAMILIA_GERADOR_MESA, FAMILIA_GERADOR_MESA_PEDESTAL, FAMILIA_GERADOR_MESA_ABAS];
  it('as três famílias estão na galeria de geradores, são mesas e ficam no limite de corpos', () => {
    for (const f of trio) {
      expect(GERADORES_MOVEIS.find((g) => g.id === f.id)?.criadorTipo, f.id).toBe('mesa');
      expect(f.categoria).toBe('mobiliario');
      expect(f.corpos!.length).toBeLessThanOrEqual(256);
    }
    expect(FAMILIA_GERADOR_MESA.corpos!.length).toBeLessThan(247);
  });
  it('a mesa comum não tem mais pedestal nem abas, e a de pedestal não tem saia nem cavalete', () => {
    const op = (f: Familia, id: string): string[] => f.parametros.find((p) => p.id === id)!.opcoes!.map((o) => String(o.valor));
    expect(op(FAMILIA_GERADOR_MESA, 'base')).not.toContain('pedestal');
    expect(op(FAMILIA_GERADOR_MESA, 'extensivel')).not.toContain('abas');
    expect(op(FAMILIA_GERADOR_MESA_PEDESTAL, 'base')).toEqual(['pedestal', 'pedestalDuplo']);
    expect(op(FAMILIA_GERADOR_MESA_PEDESTAL, 'pePedestal')).toContain('sabre');
    expect(FAMILIA_GERADOR_MESA_PEDESTAL.parametros.some((p) => p.id === 'formaCavalete')).toBe(false);
  });
  it('todos os tipos de cada família resolvem sem erro e têm corpos', () => {
    for (const f of trio) for (const t of f.tipos) {
      const r = resolver(f, t.id);
      expect((r.corpos ?? []).length, `${f.id}/${t.id}`).toBeGreaterThan(0);
    }
  });
  it('os tipos de pedestal mantêm os ids de antes da separação', () => {
    expect(FAMILIA_GERADOR_MESA_PEDESTAL.tipos.map((t) => t.id)).toEqual(expect.arrayContaining(['pedestal_pedra', 'pedestal_oval_duplo', 'lateral_redonda', 'mesa_central', 'pedestal_sabre']));
  });
});

describe('mesa de pedestal: pé em sabre toca o chão e nasce da coluna', () => {
  const r = resolver(FAMILIA_GERADOR_MESA_PEDESTAL, 'pedestal_sabre');
  it('as quatro cópias do pé tocam o chão e a coluna em vaso existe sozinha', () => {
    const ids = new Set((r.corpos ?? []).map((c) => c.id));
    expect(ids.has('colunaVaso')).toBe(true);
    expect(ids.has('colunaCil')).toBe(false);
    for (let i = 1; i <= 4; i++) expect(caixaDe(r, (id, k) => id === 'peSabre' && k === i).min[2]).toBeLessThan(1);
  });
  it('coluna quadrada ou torneada não duplicam a coluna em vaso', () => {
    const q = resolver(FAMILIA_GERADOR_MESA_PEDESTAL, 'pedestal_sabre', { colunaPedestal: 'quadrada' });
    expect((q.corpos ?? []).some((c) => c.id === 'colunaQuad')).toBe(false);
  });
});

describe('mesa borboleta: abas abertas e fechadas', () => {
  const aberta = resolver(FAMILIA_GERADOR_MESA_ABAS, 'borboleta_aberta');
  const fechada = resolver(FAMILIA_GERADOR_MESA_ABAS, 'borboleta_fechada');
  const topo = (r: ReturnType<typeof resolverFamilia>): Caixa => caixaDe(r, (id) => id === 'tampoCentralCorpo');
  const aba = (r: ReturnType<typeof resolverFamilia>, id: string): Caixa => caixaDe(r, (x) => x === id);
  const pernas = (r: ReturnType<typeof resolverFamilia>): Caixa => caixaDe(r, (id) => id === 'pernaTorneada' || id === 'blocoPePerna' || id === 'blocoTopoPerna');

  it('aberta: as abas ficam planas, coplanares com o tampo, e a largura total é P + 2 aba', () => {
    const t = topo(aberta);
    for (const id of ['abaTras', 'abaFrente']) {
      const a = aba(aberta, id);
      expect(a.min[2]).toBeCloseTo(t.min[2], 1);
      expect(a.max[2]).toBeCloseTo(t.max[2], 1);
    }
    const largura = aba(aberta, 'abaTras').max[1] - aba(aberta, 'abaFrente').min[1];
    expect(largura).toBeCloseTo(600 + 2 * 220, 0);
  });
  it('fechada: as abas pendem abaixo do tampo, rente à borda, sem passar da largura do tampo mais a espessura', () => {
    const t = topo(fechada);
    for (const id of ['abaTras', 'abaFrente']) {
      const a = aba(fechada, id);
      expect(a.max[2]).toBeCloseTo(t.max[2], 1);
      expect(a.min[2]).toBeLessThan(t.min[2] - 150);
    }
    expect(aba(fechada, 'abaTras').min[1]).toBeGreaterThanOrEqual(t.max[1] - 0.6);
    expect(aba(fechada, 'abaFrente').max[1]).toBeLessThanOrEqual(t.min[1] + 0.6);
    expect(aba(fechada, 'abaTras').max[1] - t.max[1]).toBeCloseTo(28, 0);
  });
  it('as abas não se interpenetram com o tampo nem com as pernas, abertas ou fechadas', () => {
    for (const r of [aberta, fechada]) {
      for (const id of ['abaTras', 'abaFrente']) {
        expect(sobrepoe(aba(r, id), topo(r)), id).toBe(false);
        for (let i = 1; i <= 4; i++) expect(sobrepoe(aba(r, id), caixaDe(r, (x, k) => x === 'pernaTorneada' && k === i)), `${id} perna ${i}`).toBe(false);
      }
    }
  });
  it('as pernas tocam o chão e o topo da gaiola encosta no tampo', () => {
    for (const r of [aberta, fechada]) {
      const p = pernas(r);
      expect(p.min[2]).toBeCloseTo(0, 1);
      expect(p.max[2]).toBeCloseTo(topo(r).min[2], 1);
    }
  });
  it('a asa giratória gira: aberta aponta para fora (y), fechada fica junto da travessa (x)', () => {
    const ca = aba(aberta, 'asaTras');
    const cf = aba(fechada, 'asaTras');
    expect(ca.max[1] - ca.min[1]).toBeGreaterThan(150);
    expect(ca.max[0] - ca.min[0]).toBeLessThan(40);
    expect(cf.max[0] - cf.min[0]).toBeGreaterThan(150);
    expect(cf.max[1] - cf.min[1]).toBeLessThan(40);
  });
  it('as asas abertas passam livres pela saia e pelas pernas', () => {
    for (const id of ['asaTras', 'asaFrente']) {
      const a = aba(aberta, id);
      for (const outro of ['saiaFE', 'saiaFD', 'saiaTE', 'saiaTD']) expect(sobrepoe(a, aba(aberta, outro)), `${id} x ${outro}`).toBe(false);
      for (const outro of ['pernaTorneada', 'blocoPePerna', 'blocoTopoPerna']) {
        for (let i = 1; i <= 4; i++) expect(sobrepoe(a, caixaDe(aberta, (x, k) => x === outro && k === i)), `${id} x ${outro} ${i}`).toBe(false);
      }
    }
  });
  it('o parâmetro aba muda a largura aberta e o aviso de aba larga dispara', () => {
    const r = resolver(FAMILIA_GERADOR_MESA_ABAS, 'borboleta_aberta', { aba: 300 });
    expect(aba(r, 'abaTras').max[1] - aba(r, 'abaFrente').min[1]).toBeCloseTo(600 + 600, 0);
    const big = resolver(FAMILIA_GERADOR_MESA_ABAS, 'borboleta_aberta', { aba: 500, P: 400 });
    expect(Number((big.env as Record<string, unknown>)['avisoAba'])).toBe(1);
    expect(Number((r.env as Record<string, unknown>)['avisoAba'])).toBe(0);
  });
  it('peças novas levam veio orientado: pernas cruzadas, abas por tábua', () => {
    const v = (id: string): string | undefined => (aberta.corpos ?? []).find((c) => c.id === id)?.variarVeio;
    expect(v('pernaTorneada')).toBe('cruzado');
    expect(v('blocoTopoPerna')).toBe('cruzado');
    expect(v('abaTras')).toBe('tabuas');
  });
});
