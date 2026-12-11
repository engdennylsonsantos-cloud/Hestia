import { afterEach, describe, expect, it } from 'vitest';
import { buildTemplate, makePlanView, type Discipline, type Element, type Project } from '@hestia/model';
import { useUi } from './state.ts';
import { visibilityOf } from './viewVisibility.ts';

/*
 * Disciplina única da vista (decisão 0063): a disciplina de trabalho é a da própria vista (Level.discipline,
 * PlanView.discipline, SectionView.discipline, View3DSettings.discipline) e muda o tom das categorias da planta.
 * Valores literais da tabela §4.2 (linha Arquitetura e linha Estrutura). O valor de sessão antigo é ignorado.
 */

afterEach(() =>
  useUi.setState({ view: 'plan', planKind: 'floor', levelId: 'lv_0', areaPlanId: null, planViewId: null, minhaDisciplina: null, sectionId: null, viewTemp: {}, selection: [], hover: null, subElemento: null }),
);

const projetoBase = (): Project => structuredClone(buildTemplate('house2'));
const doTipo = (p: Project, kind: Element['kind']): Element => Object.values(p.elements).find((e) => e.kind === kind)!;

/** Elemento de teste sem geometria: o tom só lê `id`, `kind` e (no componente) a família. */
function elementoForjado(p: Project, id: string, kind: Element['kind']): Element {
  const e = { id, kind, levelId: 'lv_0' } as unknown as Element;
  p.elements[id] = e;
  return e;
}

const vista = (planViewId: string | null, minhaDisciplina: Discipline | null) => ({
  ...useUi.getState(),
  view: 'plan' as const,
  planKind: 'floor' as const,
  levelId: 'lv_0',
  areaPlanId: null,
  planViewId,
  minhaDisciplina,
  sectionId: null,
  viewTemp: {},
});

describe('a disciplina da vista muda o tom por categoria (decisão 0063)', () => {
  it('sem minhaDisciplina, a planta padrão (Arquitetura) mantém o desenho de hoje', () => {
    const p = projetoBase();
    const vis = visibilityOf(p, vista(null, null));
    expect(vis.halftone.size).toBe(0);
    expect(vis.hidden.size).toBe(0);
    expect(vis.revealed.size).toBe(0);
  });

  it("com a vista de Estrutura na planta padrão, parede/porta ficam em meio-tom e pilar/viga normais", () => {
    const p = projetoBase();
    const parede = doTipo(p, 'wall');
    const porta = doTipo(p, 'door');
    const pilar = elementoForjado(p, 'col_teste', 'column');
    const viga = elementoForjado(p, 'viga_teste', 'beam');

    // premissa atualizada (decisão 0063 / dono 10/12): a disciplina é a da vista, não a de sessão.
    p.levels = p.levels.map((l) => (l.id === 'lv_0' ? { ...l, discipline: 'estrutura' } : l));
    const vis = visibilityOf(p, vista(null, null));
    expect(vis.halftone.has(parede.id)).toBe(true);
    expect(vis.halftone.has(porta.id)).toBe(true);
    expect(vis.hidden.has(parede.id)).toBe(false);
    expect(vis.halftone.has(pilar.id)).toBe(false);
    expect(vis.hidden.has(pilar.id)).toBe(false);
    expect(vis.halftone.has(viga.id)).toBe(false);
    expect(vis.hidden.has(viga.id)).toBe(false);
  });

  it("com uma planta de Estrutura, o tom de Estrutura vence o da planta de Elétrico", () => {
    const p = projetoBase();
    // premissa atualizada (decisão 0063 / dono 10/12): a disciplina é a da vista; duas plantas no mesmo nível.
    p.planViews = [
      makePlanView({ id: 'pv_ele', levelId: 'lv_0', name: 'Elétrico', discipline: 'eletrico' }),
      makePlanView({ id: 'pv_est', levelId: 'lv_0', name: 'Estrutura', discipline: 'estrutura' }),
    ];
    const parede = doTipo(p, 'wall');
    const pilar = elementoForjado(p, 'col_teste', 'column');

    // Na planta de Elétrico, Arquitetura e Estrutura ficam em meio-tom (§4.2, linha Elétrico).
    const semMinha = visibilityOf(p, vista('pv_ele', null));
    expect(semMinha.halftone.has(parede.id)).toBe(true);
    expect(semMinha.halftone.has(pilar.id)).toBe(true);

    // Na planta de Estrutura, a parede continua em meio-tom e o pilar passa a normal.
    const comVista = visibilityOf(p, vista('pv_est', null));
    expect(comVista.halftone.has(parede.id)).toBe(true);
    expect(comVista.halftone.has(pilar.id)).toBe(false);
    expect(comVista.hidden.has(pilar.id)).toBe(false);
  });

  it('trocar a disciplina da vista restaura os tons da planta (o cache não reaproveita o tom anterior)', () => {
    const base = projetoBase();
    const parede = doTipo(base, 'wall');

    // premissa atualizada (decisão 0063 / dono 10/12): a disciplina é a da vista; cada comando do store cria um projeto novo.
    const comVista = structuredClone(base);
    comVista.levels = comVista.levels.map((l) => (l.id === 'lv_0' ? { ...l, discipline: 'estrutura' } : l));
    expect(visibilityOf(comVista, vista(null, null)).halftone.has(parede.id)).toBe(true);

    const semDisciplina = structuredClone(comVista);
    semDisciplina.levels = semDisciplina.levels.map((l) => (l.id === 'lv_0' ? { ...l, discipline: undefined } : l));
    const semMinha = visibilityOf(semDisciplina, vista(null, null));
    expect(semMinha.halftone.has(parede.id)).toBe(false);
    expect(semMinha.hidden.has(parede.id)).toBe(false);
  });

  it('o projeto serializado não ganha minhaDisciplina', () => {
    const p = projetoBase();
    const antes = JSON.stringify(p);

    useUi.setState({ minhaDisciplina: 'estrutura' });
    visibilityOf(p, vista(null, 'estrutura'));

    expect(JSON.stringify(p)).toBe(antes);
    expect(Object.keys(JSON.parse(JSON.stringify(p)) as Record<string, unknown>)).not.toContain('minhaDisciplina');
  });
});
