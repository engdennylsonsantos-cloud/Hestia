import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, isComponent, makeWall, ProjectStore, type Id, type Project } from '@hestia/model';
import { useUi } from '../../editor/state.ts';
import { ACTIONS, type RibbonCtx } from './actions.ts';
import { txt, type RibbonItem } from './model.ts';
import { TABS } from './tabs.ts';
import { cancelarInsercaoBloco, confirmarInsercaoBloco, moverInsercaoBloco, useInsercaoBloco } from '../viewport/inserirBloco.ts';
import { ITENS_PONTO_ELETRICO, iniciarPontoEletrico, opcoesDasTeclas, gravarPontoEletrico, definicaoDoPonto } from './pontoEletrico.ts';

/*
 * Ficha M51: "Sistemas > Elétrico > Ponto elétrico" põe o ponto na parede dentro de uma caixa, pelo caminho da inserção
 * ao vivo. Aqui: o menu, as teclas e a gravação (um só Ctrl+Z desfaz caixa e dispositivo).
 */

const folhas = (items: RibbonItem[]): RibbonItem[] =>
  items.flatMap((it) => (it.kind === 'stack' ? folhas(it.items) : it.kind === 'split' ? [it.main, ...folhas(it.menu)] : [it]));

const componentes = (p: Project) => Object.values(p.elements).filter(isComponent);

const ctx = (view: string): RibbonCtx => ({ view } as unknown as RibbonCtx);

function projetoComParede(): { store: ProjectStore; levelId: Id; paredeId: Id } {
  const store = new ProjectStore(createEmptyProject('ponto'));
  const levelId = store.project.levels[0]!.id;
  store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId, a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 2.8 }) });
  useUi.setState({ levelId, selection: [], view: 'plan' });
  return { store, levelId, paredeId: 'w1' };
}

describe('faixa: Ponto elétrico (M51)', () => {
  beforeEach(() => cancelarInsercaoBloco());

  it('o painel Elétrico tem o botão dividido com os nove tipos de ponto', () => {
    const eletrico = TABS.flatMap((tb) => tb.panels).find((pn) => pn.id === 'sis-eletrico');
    const acoes = folhas(eletrico!.items).flatMap((it) => (it.kind === 'action' ? [it.action] : []));
    for (const d of ITENS_PONTO_ELETRICO) expect(acoes, d.id).toContain(d.id);
    expect(ITENS_PONTO_ELETRICO).toHaveLength(9);
  });

  it('cada ação tem rótulo em PT e EN e só roda em planta ou 3D', () => {
    expect(txt(ACTIONS.pontoTomada.label, 'pt')).toBe('Tomada');
    expect(txt(ACTIONS.pontoTomada.label, 'en')).toBe('Outlet');
    expect(ACTIONS.pontoTomada.disabled?.(ctx('sheet'))).toBeTruthy();
    expect(ACTIONS.pontoTomada.disabled?.(ctx('plan'))).toBe(false);
  });

  it('teclas: Ctrl não agrupa, Alt bancada, Alt+Shift alta, Shift empilha', () => {
    expect(opcoesDasTeclas({ ctrl: false, alt: false, shift: false })).toEqual({ agrupar: true, nivelAltura: 'padrao', empilhar: false });
    expect(opcoesDasTeclas({ ctrl: true, alt: false, shift: false }).agrupar).toBe(false);
    expect(opcoesDasTeclas({ ctrl: false, alt: true, shift: false }).nivelAltura).toBe('media');
    expect(opcoesDasTeclas({ ctrl: false, alt: true, shift: true })).toMatchObject({ nivelAltura: 'alta', empilhar: false });
    expect(opcoesDasTeclas({ ctrl: false, alt: false, shift: true }).empilhar).toBe(true);
  });

  it('clicar na parede grava caixa e tomada numa transação e um undo desfaz tudo', () => {
    const { store } = projetoComParede();
    const antes = componentes(store.project).length;
    expect(iniciarPontoEletrico('pontoTomada', store)).toBe(true);
    moverInsercaoBloco({ x: 2, y: 0.05 }, { semEncaixe: true });
    const id = confirmarInsercaoBloco(false, store);
    expect(id).not.toBeNull();
    const comps = componentes(store.project);
    expect(comps.length).toBe(antes + 2);
    const disp = comps.find((c) => c.id === id)!;
    expect(isComponent(disp)).toBe(true);
    expect(disp.caixaId).toBeTruthy();
    expect(useInsercaoBloco.getState().ativo).toBeNull();
    store.undo();
    expect(componentes(store.project).length).toBe(antes);
  });

  it('fora de qualquer parede não grava nada e a inserção continua ativa', () => {
    const { store } = projetoComParede();
    iniciarPontoEletrico('pontoTomada', store);
    moverInsercaoBloco({ x: 2, y: 5 }, { semEncaixe: true });
    const antes = componentes(store.project).length;
    expect(confirmarInsercaoBloco(false, store)).toBeNull();
    expect(componentes(store.project).length).toBe(antes);
    expect(useInsercaoBloco.getState().ativo).not.toBeNull();
  });

  it('gravarPontoEletrico com Ctrl cria caixa nova ao lado de uma existente', () => {
    const { store, levelId } = projetoComParede();
    iniciarPontoEletrico('pontoTomada', store);
    moverInsercaoBloco({ x: 2, y: 0.05 }, { semEncaixe: true });
    confirmarInsercaoBloco(false, store);
    iniciarPontoEletrico('pontoTomada', store);
    moverInsercaoBloco({ x: 2.02, y: 0.05 }, { semEncaixe: true });
    const a = useInsercaoBloco.getState().ativo!;
    const id = gravarPontoEletrico(definicaoDoPonto('pontoTomada'), { ponto: { x: 2.02, y: 0.05 }, rascunho: a.rascunho, levelId, store, familia: a.familia }, { ctrl: true, alt: false, shift: false });
    expect(id).not.toBeNull();
    const caixas = componentes(store.project).filter((c) => c.familyId.startsWith('fam_caixa'));
    expect(caixas).toHaveLength(2);
  });
});
