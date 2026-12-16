import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, familiaDaBiblioteca, isComponent, ProjectStore } from '@hestia/model';
import { useUi } from '../../editor/state.ts';
import { ACTIONS } from './actions.ts';
import { txt, type RibbonItem } from './model.ts';
import { TABS } from './tabs.ts';
import { cancelarInsercaoBloco, confirmarInsercaoBloco, moverInsercaoBloco, useInsercaoBloco } from '../viewport/inserirBloco.ts';
import { ALTURAS_POR_FAMILIA, alturasDoAparelho, aparelhoLiberadoNaDisciplina, esquecerUltimoAparelho, iniciarInsercaoDeAparelho, IDS_DA_PALETA, PALETA_APARELHOS, ultimoAparelho } from './aparelhoSanitario.ts';

/*
 * Ficha M44: "Sistemas ▸ Hidráulica ▸ Aparelho sanitário" deixa de ser "em breve", abre a paleta e coloca o aparelho pelo caminho da
 * Biblioteca, com as alturas de instalação das notas de projeto gravadas na instância. Valores padrão das notas: 650 (água) e 500 (esgoto) na pia.
 */

const folhas = (items: RibbonItem[]): RibbonItem[] =>
  items.flatMap((it) => (it.kind === 'stack' ? folhas(it.items) : it.kind === 'split' ? [it.main, ...folhas(it.menu)] : [it]));

const loja = (): ProjectStore => {
  const store = new ProjectStore(createEmptyProject('aparelhos'));
  useUi.setState({ levelId: store.project.levels[0]!.id, selection: [], view: 'plan', options: { ...useUi.getState().options, componentFamilyId: undefined } });
  return store;
};

const colocar = (store: ProjectStore, familiaId: string, x: number, y: number): string => {
  expect(iniciarInsercaoDeAparelho(familiaId, store)).toBe(true);
  moverInsercaoBloco({ x, y }, { semEncaixe: true });
  const id = confirmarInsercaoBloco(false, store);
  expect(id).not.toBeNull();
  return id!;
};

beforeEach(() => { cancelarInsercaoBloco(); esquecerUltimoAparelho(); });

describe('paleta de aparelhos', () => {
  it('todo id da paleta existe na biblioteca MEP e nenhum se repete', () => {
    // Os aparelhos moram na biblioteca MEP e nas famílias de exemplo de hidrossanitário: basta a biblioteca achar o id.
    for (const id of IDS_DA_PALETA) expect(familiaDaBiblioteca(id), id).toBeDefined();
    expect(new Set(IDS_DA_PALETA).size).toBe(IDS_DA_PALETA.length);
    expect(PALETA_APARELHOS.map((g) => g.id)).toEqual(['banho', 'cozinha', 'reservatorio', 'equipamentos']);
  });

  it('o painel Hidráulica tem a ação e "Aparelho sanitário" não é mais "em breve"', () => {
    const painel = TABS.flatMap((tb) => tb.panels).find((pn) => pn.id === 'sis-hidraulica')!;
    const itens = folhas(painel.items);
    expect(itens.some((it) => it.kind === 'action' && it.action === 'aparelhoSanitario')).toBe(true);
    expect(itens.filter((it) => it.kind === 'soon' && txt(it.label, 'pt') === 'Aparelho sanitário')).toHaveLength(0);
    expect(txt(ACTIONS.aparelhoSanitario.label, 'pt')).toBe('Aparelho sanitário');
    expect(txt(ACTIONS.aparelhoSanitario.label, 'en')).toBe('Fixture');
  });

  it('o botão abre a paleta e só vale em planta ou 3D', () => {
    useUi.setState({ dialog: null });
    ACTIONS.aparelhoSanitario.run();
    expect(useUi.getState().dialog).toBe('aparelhoSanitario');
    expect(ACTIONS.aparelhoSanitario.disabled?.({ view: 'plan' } as never)).toBe(false);
    expect(ACTIONS.aparelhoSanitario.disabled?.({ view: 'sheet' } as never)).not.toBe(false);
    useUi.setState({ dialog: null });
  });
});

describe('alturas de instalação pelas notas', () => {
  it('a pia de cozinha sai com 650 / 650 / 500 sem nenhuma nota editada', () => {
    const p = loja().project;
    expect(alturasDoAparelho(p, familiaDaBiblioteca('fam_pia_cozinha')!)).toEqual({ hAF: 650, hAQ: 650, hEsg: 500 });
  });

  it('só grava o parâmetro que a família tem', () => {
    const p = loja().project;
    const semParametros = { id: 'fam_pia_cozinha', parametros: [{ id: 'hAF' }] } as unknown as Parameters<typeof alturasDoAparelho>[1];
    expect(alturasDoAparelho(p, semParametros)).toEqual({ hAF: 650 });
    expect(alturasDoAparelho(p, { id: 'fam_sem_tabela', parametros: [] })).toEqual({});
  });

  it('a nota editada vale para o aparelho novo e a tabela cita só chaves de altura', () => {
    const s = loja();
    s.exec({ type: 'setNotaProjeto', chave: 'altura.aguaPia', valor: 700 });
    expect(alturasDoAparelho(s.project, familiaDaBiblioteca('fam_pia_cozinha')!)).toEqual({ hAF: 700, hAQ: 700, hEsg: 500 });
    for (const chaves of Object.values(ALTURAS_POR_FAMILIA)) for (const chave of Object.values(chaves)) expect(chave.startsWith('altura.')).toBe(true);
  });

  it('chuveiro e torneira de jardim usam a altura de instalação', () => {
    const p = loja().project;
    expect(alturasDoAparelho(p, familiaDaBiblioteca('fam_chuveiro_eletrico')!)).toEqual({ hInst: 2100 });
    expect(alturasDoAparelho(p, familiaDaBiblioteca('fam_torneira_jardim')!)).toEqual({ hInst: 600 });
  });
});

describe('inserção do aparelho', () => {
  it('coloca a pia com as alturas das notas; a nota nova não mexe na pia antiga', () => {
    const s = loja();
    const a = colocar(s, 'fam_pia_cozinha', 1, 1);
    s.exec({ type: 'setNotaProjeto', chave: 'altura.aguaPia', valor: 700 });
    const b = colocar(s, 'fam_pia_cozinha', 3, 1);
    const pia = (id: string) => { const e = s.project.elements[id]; return isComponent(e) ? e.values : undefined; };
    expect(pia(a)).toMatchObject({ hAF: 650, hAQ: 650, hEsg: 500 });
    expect(pia(b)).toMatchObject({ hAF: 700, hAQ: 700, hEsg: 500 });
  });

  it('desfazer tira o aparelho num só passo e o último aparelho fica lembrado', () => {
    const s = loja();
    const id = colocar(s, 'fam_tanque_lavar', 1, 1);
    expect(s.project.elements[id]).toBeDefined();
    s.undo();
    expect(s.project.elements[id]).toBeUndefined();
    expect(ultimoAparelho()).toBe('fam_tanque_lavar');
  });

  it('família inexistente não inicia inserção', () => {
    const s = loja();
    expect(iniciarInsercaoDeAparelho('fam_que_nao_existe', s)).toBe(false);
    expect(useInsercaoBloco.getState().ativo).toBeNull();
  });
});

describe('disciplina', () => {
  it('só a disciplina Hidrossanitário (ou nenhuma) libera a paleta', () => {
    // premissa atualizada (decisão 0063 / dono 10/12): só a disciplina da vista conta; o 1º argumento legado é ignorado.
    expect(aparelhoLiberadoNaDisciplina(null, null)).toBe(true);
    expect(aparelhoLiberadoNaDisciplina(null, 'hidrossanitario')).toBe(true);
    expect(aparelhoLiberadoNaDisciplina(null, 'arquitetura')).toBe(false);
    expect(aparelhoLiberadoNaDisciplina(null, 'eletrico')).toBe(false);
  });
});
