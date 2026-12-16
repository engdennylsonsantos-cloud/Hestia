import { createEmptyProject, FAMILIA_ARMARIO, ProjectStore, type Component, type Familia, type Ligacao, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { aplicarBitolasHidraulicas } from './dimensionamentoHidraulicoAplicar.ts';

/*
 * "Aplicar bitola" (frente c-dimens): as duas trocas passam pelo motor de troca de bitola e entram numa única transação.
 * Os números esperados são literais (DN 15 → 32 e DN 25 → 32: um só aparelho de peso alto exige 32 em toda a rede), não
 * calculados pelo código testado.
 */

const BASE = createEmptyProject('t');

function familiaTubo(id: string, dominio: Ligacao['dominio'], bitolas: number[]): Familia {
  const base = { dominio, secao: 'redonda' as const, diametro: String(Math.max(...bitolas)) };
  return {
    ...structuredClone(FAMILIA_ARMARIO),
    id,
    nome: id,
    categoria: 'tubulacao',
    pecas: [], ferragens: [], conectores: [], planos: [], escolhas: [], corpos: [], aninhados: [],
    parametros: [{ id: 'DN', nome: 'Diâmetro nominal', tipo: 'enum', escopo: 'tipo', padrao: bitolas[0] ?? 20, opcoes: bitolas.map((dn) => ({ valor: dn, rotulo: `DN ${dn}` })) }],
    ligacoes: [
      { id: 'a', nome: 'A', ...base, posicao: ['0', '0', '0'], direcao: ['-1', '0', '0'], fluxo: 'ambos' },
      { id: 'b', nome: 'B', ...base, posicao: ['1000', '0', '0'], direcao: ['1', '0', '0'], fluxo: 'ambos' },
    ],
    tipos: [],
    tipoPadrao: undefined,
  };
}

function familiaPonto(id: string, nome: string, dominio: Ligacao['dominio'], fluxo: Ligacao['fluxo'], categoria: Familia['categoria']): Familia {
  return {
    ...structuredClone(FAMILIA_ARMARIO),
    id,
    nome,
    categoria,
    pecas: [], ferragens: [], conectores: [], planos: [], escolhas: [], corpos: [], aninhados: [],
    parametros: [],
    ligacoes: [{ id: 'ponto', nome: 'Ponto', dominio, secao: 'redonda', diametro: '20', posicao: ['0', '0', '0'], direcao: ['-1', '0', '0'], fluxo }],
    tipos: [],
    tipoPadrao: undefined,
  };
}

function inst(id: string, x: number, familyId: string, values: Record<string, number> = {}): Component {
  return { id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x, y: 0, z: 0, rotation: 0, mirrored: false, mark: '', values };
}

function ligar(a: Component, la: string, b: Component, lb: string): [Component, Component] {
  return [
    { ...a, ligacoes: { ...(a.ligacoes ?? {}), [la]: { componenteId: b.id, ligacaoId: lb } } },
    { ...b, ligacoes: { ...(b.ligacoes ?? {}), [lb]: { componenteId: a.id, ligacaoId: la } } },
  ];
}

/** Água: caixa → t1 (DN 15) → t2 (DN 25) → pia (peso 100 exige DN 32). */
function projeto(): Project {
  const caixa = inst('caixa', 0, 'fam_caixa_dagua');
  const t1 = inst('t1', 0, 'tubo_agua', { DN: 15, L: 1000 });
  const t2 = inst('t2', 1, 'tubo_agua', { DN: 25, L: 1000 });
  const pia = inst('pia', 2, 'fam_pia_cozinha');
  const pares: [Component, string, Component, string][] = [[caixa, 'ponto', t1, 'a'], [t1, 'b', t2, 'a'], [t2, 'b', pia, 'ponto']];
  const mapa = new Map<string, Component>([[caixa.id, caixa], [t1.id, t1], [t2.id, t2], [pia.id, pia]]);
  for (const [a, la, b, lb] of pares) {
    const [na, nb] = ligar(mapa.get(a.id) as Component, la, mapa.get(b.id) as Component, lb);
    mapa.set(na.id, na);
    mapa.set(nb.id, nb);
  }
  return {
    ...BASE,
    notasProjeto: { 'hidro.peso.pia': { valor: 100 } },
    componentFamilies: Object.fromEntries([
      ['fam_caixa_dagua', familiaPonto('fam_caixa_dagua', 'Caixa d’água', 'agua_fria', 'saida', 'reservatorio')],
      ['fam_pia_cozinha', familiaPonto('fam_pia_cozinha', 'Pia de cozinha', 'agua_fria', 'entrada', 'loucas')],
      ['tubo_agua', familiaTubo('tubo_agua', 'agua_fria', [15, 20, 25, 32])],
    ]),
    elements: Object.fromEntries([...mapa.values()].map((c) => [c.id, c])),
  };
}

const ambiente = (store: ProjectStore) => ({ project: () => store.project, exec: (c: Parameters<typeof store.exec>[0]) => store.exec(c), transaction: (r: string, f: () => void) => store.transaction(r, f) });

describe('aplicar bitolas hidráulicas', () => {
  it('troca os dois trechos subdimensionados numa única transação', () => {
    const store = new ProjectStore(projeto());
    const r = aplicarBitolasHidraulicas(ambiente(store));
    expect(r).toMatchObject({ ok: true, alterados: 2 });
    const dn = (id: string): number | undefined => {
      const e = store.project.elements[id];
      const v = e?.kind === 'component' ? e.values?.DN : undefined;
      return typeof v === 'number' ? v : undefined;
    };
    expect(dn('t1')).toBe(32);
    expect(dn('t2')).toBe(32);
    store.undo();
    expect(dn('t1')).toBe(15);
    expect(dn('t2')).toBe(25);
  });

  it('sem trecho subdimensionado não muda o projeto', () => {
    const store = new ProjectStore(projeto());
    for (const id of ['t1', 't2']) {
      const e = store.project.elements[id];
      if (e?.kind === 'component') store.exec({ type: 'updateComponent', id, patch: { values: { DN: 32, L: 1000 } } });
    }
    const antes = store.project;
    const r = aplicarBitolasHidraulicas(ambiente(store));
    expect(r).toMatchObject({ ok: true, alterados: 0 });
    expect(store.project).toBe(antes);
  });
});
