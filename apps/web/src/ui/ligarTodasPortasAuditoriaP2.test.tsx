import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { trechoDeTubo } from '@hestia/engine';
import { createEmptyProject, FAMILIA_ARMARIO, familiaDaBiblioteca, type Familia, type Project } from '@hestia/model';
import { editor } from '../editor/controller.ts';
import { useUi } from '../editor/state.ts';
import { ComponentProperties } from './ComponentProperties.tsx';
import { comComponente, ID_LIGAR_TODAS } from './componenteMenu.ts';
import type { ContextMenuCtx } from '../editor/contextMenu.ts';
import { ACTIONS } from './ribbon/actions.ts';
import type { RibbonItem, RibbonPanel } from './ribbon/model.ts';
import { TABS } from './ribbon/tabs.ts';

/*
 * Auditoria de usabilidade P2-1: "Ligar todas as portas" também na faixa (aba Sistemas, junto do Ligar) e no menu de
 * contexto do aparelho, aceitando seleção mista (vaso + lavatório + chuveiro) no painel de Propriedades.
 */

const familia = (id: string): Familia => structuredClone(familiaDaBiblioteca(id) as Familia);

const ctxCom = (kinds: string[]): ContextMenuCtx => ({
  view: 'plan', tool: 'select', selectionKinds: kinds, hasSelection: kinds.length > 0, singleType: false, recent: [], last: null, canSelectPrevious: false,
  propsOpen: true, browserOpen: false, lang: 'pt', reveal: false, singleCategory: null, hasHidden: false, hasClip: false, canCopy: true,
});

const folhas = (items: readonly RibbonItem[]): RibbonItem[] =>
  items.flatMap((it) => (it.kind === 'stack' ? folhas(it.items) : it.kind === 'split' ? [it.main, ...folhas(it.menu)] : [it]));

const painel = (id: string): RibbonPanel => {
  const p = TABS.flatMap((tb) => tb.panels).find((pn) => pn.id === id);
  if (!p) throw new Error(`painel ausente: ${id}`);
  return p;
};

function projetoComAparelhos(): Project {
  const p = createEmptyProject('p2-1');
  p.componentFamilies = {};
  for (const id of ['fam_vaso_sanitario', 'fam_lavatorio']) p.componentFamilies[id] = familia(id);
  p.elements['vs1'] = { id: 'vs1', kind: 'component', familyId: 'fam_vaso_sanitario', typeId: 'vaso360', levelId: 'lv_0', order: 1, x: 3.5, y: 1.5, z: 0.6, rotation: 0, mirrored: false, values: { L: 360, P: 700, A: 400, hB: 200 }, mark: 'VS-1' };
  p.elements['lav1'] = { id: 'lav1', kind: 'component', familyId: 'fam_lavatorio', typeId: null, levelId: 'lv_0', order: 2, x: 2, y: 1.5, z: 0.9, rotation: 0, mirrored: false, values: {}, mark: 'LAV-1' };
  return p;
}

afterEach(() => {
  useUi.setState({ selection: [], levelId: 'lv_0', view: 'plan', planKind: 'floor', planViewId: null });
});

describe('"Ligar todas as portas" na faixa (P2-1)', () => {
  it('a ação existe, funciona em planta e aceita seleção mista', () => {
    expect(ACTIONS.ligarTodasPortas.label).toEqual({ pt: 'Ligar todas as portas', en: 'Connect all ports' });
    expect(ACTIONS.ligarTodasPortas.disabled?.({ view: 'plan' } as never)).toBe(false);
    expect(ACTIONS.ligarTodasPortas.disabled?.({ view: '3d' } as never)).toBe(false);
    expect(ACTIONS.ligarTodasPortas.disabled?.({ view: 'sheet' } as never)).not.toBe(false);
  });

  it('fica na aba Sistemas, no grupo Ligações, ao lado do Ligar; o Aparelho sanitário (Hidráulica) ganha botão grande com rótulo', () => {
    const ligarTodas = folhas(painel('sis-ligacoes').items).find((it) => it.kind === 'action' && it.action === 'ligarTodasPortas');
    const itens = folhas(painel('sis-hidraulica').items);
    const aparelho = itens.find((it) => it.kind === 'action' && it.action === 'aparelhoSanitario');
    expect(ligarTodas).toMatchObject({ kind: 'action', size: 'small' });
    expect(aparelho).toMatchObject({ kind: 'action', size: 'large' });
  });

  it('a ação liga as portas abertas de uma seleção mista (vaso + lavatório) e resume na barra', () => {
    const p = projetoComAparelhos();
    const fEsg = familiaDaBiblioteca('fam_tubo_esgoto')!;
    p.componentFamilies![fEsg.id] = structuredClone(fEsg);
    p.elements['rede'] = trechoDeTubo([0, 0, 0.2], [7, 0, 0.2], fEsg, 100, { id: 'rede', levelId: 'lv_0' })!;
    editor.load(p, 'p2-1c.hestia.json');
    useUi.setState({ levelId: 'lv_0', selection: ['vs1', 'lav1'] });
    ACTIONS.ligarTodasPortas.run();
    const status = useUi.getState().status as { key: string; args: { ok: number; pend: number } };
    expect(status.key).toBe('m13_resumo_status');
    expect(status.args.ok).toBeGreaterThanOrEqual(1);
  });
});

describe('"Ligar todas as portas" no menu de contexto (P2-1)', () => {
  it('aparece para aparelhos com portas, inclusive com seleção mista', () => {
    const familias = { 'fam_vaso_sanitario': familia('fam_vaso_sanitario'), 'fam_lavatorio': familia('fam_lavatorio') };
    const vaso = { id: 'vs1', kind: 'component' as const, familyId: 'fam_vaso_sanitario', typeId: null, levelId: 'lv_0', order: 1, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' };
    const lav = { ...vaso, id: 'lav1', familyId: 'fam_lavatorio', order: 2 };
    const ctx = ctxCom(['component', 'component']);
    const menu = comComponente([], ctx, 'pt', [vaso, lav], familias, createEmptyProject('menu'));
    expect(menu.find((e) => e.id === ID_LIGAR_TODAS)?.label).toBe('Ligar todas as portas');
  });

  it('não aparece para uma peça sem portas de tubulação', () => {
    const familias = { [FAMILIA_ARMARIO.id]: structuredClone(FAMILIA_ARMARIO) };
    const armario = { id: 'a1', kind: 'component' as const, familyId: FAMILIA_ARMARIO.id, typeId: null, levelId: 'lv_0', order: 1, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' };
    const menu = comComponente([], ctxCom(['component']), 'pt', [armario], familias, createEmptyProject('menu'));
    expect(menu.some((e) => e.id === ID_LIGAR_TODAS)).toBe(false);
  });
});

describe('"Ligar todas as portas" no painel com famílias mistas (P2-1)', () => {
  it('vaso + lavatório mostram o botão mesmo sem uma família comum', () => {
    editor.load(projetoComAparelhos(), 'p2-1.hestia.json');
    useUi.setState({ levelId: 'lv_0', selection: ['vs1', 'lav1'] });
    const html = renderToStaticMarkup(createElement(ComponentProperties, { ids: ['vs1', 'lav1'] }));
    expect(html).toContain('id="btn-ligar-todas-portas"');
    expect(html).toContain('Vários');
  });

  it('sem peça com portas o botão não aparece no painel misto', () => {
    const p = createEmptyProject('p2-1b');
    p.componentFamilies = { [FAMILIA_ARMARIO.id]: structuredClone(FAMILIA_ARMARIO) };
    p.elements['a1'] = { id: 'a1', kind: 'component', familyId: FAMILIA_ARMARIO.id, typeId: null, levelId: 'lv_0', order: 1, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' };
    p.elements['a2'] = { ...p.elements['a1']!, id: 'a2', familyId: FAMILIA_ARMARIO.id, order: 2 };
    editor.load(p, 'p2-1b.hestia.json');
    useUi.setState({ levelId: 'lv_0', selection: ['a1', 'a2'] });
    const html = renderToStaticMarkup(createElement(ComponentProperties, { ids: ['a1', 'a2'] }));
    expect(html).not.toContain('id="btn-ligar-todas-portas"');
  });
});
