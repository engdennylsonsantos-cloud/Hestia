import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject, makePlanView, makeView3DView, ProjectStore } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { t, useI18n } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { chaveDaPreferencia, fonteEmPrancha, gravarModoDeNavegacao, lerModoDeNavegacao, modoInicial, rotuloComContagem } from './navModos.ts';
import { VistasPorDisciplina, VistasPorPavimento, VistasPorTipo, ViewsTree } from './Views.tsx';

/** Projeto de teste: plantas em duas disciplinas, um corte, uma elevação e uma vista 3D salva. */
function projeto(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_a', levelId: 'lv_0', name: 'Fôrmas', discipline: 'estrutura' }) });
  s.exec({ type: 'addPlanView', plan: makePlanView({ id: 'pv_b', levelId: 'lv_0', name: 'Tomadas', discipline: 'eletrico' }) });
  s.exec({ type: 'addView', view: { id: 'sv_1', name: 'Corte AA', kind: 'section', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, depth: 5 } });
  s.exec({ type: 'addView', view: { id: 'ev_1', name: 'Fachada Norte', kind: 'elevation', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, depth: 5 } });
  s.exec({ type: 'addView3d', view: makeView3DView(s.project, { id: 'v3d_a', name: 'Perspectiva', discipline: 'estrutura' }) });
  editor.load(s.project, 'teste.hestia.json');
  useUi.setState({ view: 'plan', planKind: 'floor', levelId: 'lv_0', planViewId: null, areaPlanId: null, view3dViewId: null, sectionId: null });
  return s;
}

function html(component: typeof VistasPorTipo, busca = '', soFora = false, ativaId: string | null = null): string {
  return renderToStaticMarkup(createElement(component, { busca, soForaDePrancha: soFora, ativaId }));
}

describe('navegador: modos de organização', () => {
  beforeEach(() => {
    useI18n.setState({ lang: 'pt' });
    projeto();
  });

  it('padrão é "Por disciplina" quando há vistas de mais de uma disciplina; senão "Por tipo"', () => {
    expect(modoInicial(createEmptyProject())).toBe('tipo');
    expect(modoInicial(editor.project)).toBe('disciplina');
  });

  it('monta a barra do topo (modo, busca e filtro) e abre no modo padrão', () => {
    const marca = renderToStaticMarkup(createElement(ViewsTree));
    expect(marca).toContain('data-node="g:views"');
    expect(marca).toContain('nav-busca-vistas');
    expect(marca).toContain('Por disciplina');
    expect(marca).toContain('Só vistas fora de prancha');
  });

  it('Por tipo de vista: grupos de sempre, com contagem e nomes sem repetição', () => {
    const marca = html(VistasPorTipo, '', false, 'pv:pv_a');
    expect(marca).toContain('data-node="g:plans"');
    expect(marca).toContain('Plantas de piso (4)');
    expect(marca).toContain('Cortes (1)');
    expect(marca).toContain('Elevações (1)');
    expect(marca).toContain('Vistas 3D (2)');
    expect(marca).not.toContain('Planta de piso)');
  });

  it('Por disciplina: cada disciplina com as vistas dela (plantas, cortes, elevações e 3D)', () => {
    useUi.setState({ planViewId: 'pv_a' });
    const marca = html(VistasPorDisciplina, '', false, 'pv:pv_a');
    expect(marca).toContain('data-node="g:navdisc:arquitetura"');
    expect(marca).toContain('data-node="g:navdisc:estrutura"');
    expect(marca).toContain('data-node="g:navdisc:eletrico"');
    expect(marca).toContain('Arquitetura (7)');
    expect(marca).toContain('Estrutura (2)');
    expect(marca).toContain('Elétrico (1)');
    expect(marca).toContain('data-node="pv:pv_a"');
    expect(marca).toContain('Fôrmas');
    // O 3D salvo e os cortes ficam no ramo da disciplina (a árvore abre o ramo da vista ativa).
    expect(html(VistasPorDisciplina, '', false, '3d:v3d_a')).toContain('Perspectiva');
    expect(html(VistasPorDisciplina, '', false, 'section:sv_1')).toContain('Corte AA');
    expect(html(VistasPorDisciplina, '', false, 'section:ev_1')).toContain('Fachada Norte');
  });

  it('Por pavimento: cada nível com todas as plantas dele e o resto em "Sem pavimento"', () => {
    useUi.setState({ planViewId: 'pv_a' });
    const marca = html(VistasPorPavimento, '', false, 'pv:pv_a');
    expect(marca).toContain('data-node="g:navpav:lv_0"');
    expect(marca).toContain('Térreo (4)');
    expect(marca).toContain('Fôrmas');
    expect(marca).toContain('Tomadas');
    expect(marca).toContain('data-node="g:navsem-pav"');
    expect(marca).toContain('Sem pavimento (4)');
    // O corte e a elevação não têm pavimento: ficam no ramo final, aberto quando são a vista ativa.
    const comCorte = html(VistasPorPavimento, '', false, 'section:sv_1');
    expect(comCorte).toContain('Corte AA');
    expect(comCorte).toContain('Fachada Norte');
  });
});

describe('navegador: busca, nomes e contagem', () => {
  beforeEach(() => {
    useI18n.setState({ lang: 'pt' });
    projeto();
  });

  it('a busca filtra pelo nome da vista e ignora acentos e caixa', () => {
    const marca = html(VistasPorTipo, 'tomadas');
    expect(marca).toContain('Tomadas');
    expect(marca).toContain('Plantas de piso (1)');
    expect(marca).not.toContain('Cortes (1)');
    expect(marca).not.toContain('Fôrmas');
  });

  it('a busca sem resultado mostra o aviso', () => {
    expect(html(VistasPorTipo, 'nada-com-este-nome')).toContain('Nenhuma vista encontrada.');
  });

  it('os nomes de grupo não repetem o tipo entre parênteses, nos sete idiomas', () => {
    expect(t('pt', 'cvn_br_floor_plans_node')).toBe('Plantas de piso');
    expect(t('pt', 'cvn_br_sections_node')).toBe('Cortes');
    expect(t('en', 'cvn_br_elevations_node')).toBe('Elevations');
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'] as const) {
      expect(t(lang, 'cvn_br_floor_plans_node')).not.toContain('(');
      expect(t(lang, 'cvn_br_sections_node')).not.toContain('(');
      expect(t(lang, 'nav_mode_discipline')).toBeTruthy();
    }
  });

  it('o rótulo do grupo leva a contagem entre parênteses', () => {
    expect(rotuloComContagem('Cortes', 3)).toBe('Cortes (3)');
    expect(rotuloComContagem('Plantas de piso', 0)).toBe('Plantas de piso (0)');
  });
});

describe('navegador: filtro de prancha e preferência de modo', () => {
  it('reconhece a vista já colocada numa prancha e deixa a 3D salva de fora', () => {
    const fontes = [{ kind: 'section', sectionId: 'sv_1' }, { kind: 'plan', levelId: 'lv_0' }] as const;
    expect(fonteEmPrancha(fontes, { kind: 'secao', viewId: 'sv_1' })).toBe(true);
    expect(fonteEmPrancha(fontes, { kind: 'secao', viewId: 'sv_2' })).toBe(false);
    expect(fonteEmPrancha(fontes, { kind: 'plano', levelId: 'lv_0' })).toBe(true);
    expect(fonteEmPrancha(fontes, { kind: 'planta', planId: 'pv_a', levelId: 'lv_0' })).toBe(false);
    expect(fonteEmPrancha(fontes, { kind: 'vista3d', viewId: 'v3d_a' })).toBe(false);
  });

  it('guarda e lê o modo escolhido por projeto', () => {
    const memoria = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => { memoria.set(k, v); },
      removeItem: (k: string) => { memoria.delete(k); },
    });
    const a = chaveDaPreferencia('Casa', 'casa.hestia.json');
    const b = chaveDaPreferencia('Casa', 'outra.hestia.json');
    expect(a).not.toBe(b);
    gravarModoDeNavegacao(a, 'pavimento');
    expect(lerModoDeNavegacao(a)).toBe('pavimento');
    expect(lerModoDeNavegacao(b)).toBeNull();
    expect(lerModoDeNavegacao(a)).not.toBe('tipo');
    vi.unstubAllGlobals();
  });
});
