import { beforeEach, describe, expect, it } from 'vitest';
import { resolverComponente } from '@hestia/engine';
import {
  categoriaDoElemento,
  createEmptyProject,
  ehPontoEletrico,
  isComponent,
  podeEditar,
  ProjectStore,
  type Component,
} from '@hestia/model';
import { useUi } from '../../editor/state.ts';
import { cancelarInsercaoBloco, confirmarInsercaoBloco, moverInsercaoBloco } from '../viewport/inserirBloco.ts';
import { iniciarInsercaoDeLuminaria } from './lightFixture.ts';

/*
 * Ferramenta Luminária na planta de Elétrico (auditoria MEP 0.2.9, P1-1 e P2-5): a peça colocada é da categoria
 * elétrica `luminaria`, selecionável/pintável na planta elétrica, e a de teto nasce na altura do forro do pavimento; a
 * arandela de parede fica na altura da própria família (`hInst`).
 */

function projetoDeTeste(): ProjectStore {
  const store = new ProjectStore(createEmptyProject('luminaria-eletrica'));
  useUi.setState({
    levelId: store.project.levels[0]!.id,
    selection: [],
    view: 'plan',
    options: { ...useUi.getState().options, componentFamilyId: undefined },
  });
  return store;
}

function inserir(store: ProjectStore, familiaId?: string): Component {
  if (familiaId) useUi.setState((s) => ({ options: { ...s.options, componentFamilyId: familiaId } }));
  expect(iniciarInsercaoDeLuminaria(store)).toBe(true);
  moverInsercaoBloco({ x: 1, y: 1 }, { semEncaixe: true });
  const id = confirmarInsercaoBloco(false, store);
  expect(id).not.toBeNull();
  const componente = store.project.elements[id!]!;
  if (!isComponent(componente)) throw new Error('a luminária colocada deveria ser um componente');
  return componente;
}

describe('luminária colocada pela ferramenta na planta de Elétrico', () => {
  beforeEach(() => {
    cancelarInsercaoBloco();
  });

  it('grava a família de categoria luminaria, disciplina eletrico, e ela seleciona e pinta no elétrico', () => {
    const store = projetoDeTeste();
    const componente = inserir(store);
    const familia = store.project.componentFamilies![componente.familyId]!;
    expect(familia.categoria).toBe('luminaria');
    expect(familia.disciplina).toBe('eletrico');
    expect(categoriaDoElemento(componente, store.project)).toBe('electricalFixture');
    expect(podeEditar(store.project, componente, 'eletrico', false)).toBe(true);
    expect(podeEditar(store.project, componente, 'arquitetura', false)).toBe(false);
    expect(ehPontoEletrico(store.project, componente)).toBe(true);
  });

  it('o spot de embutir nasce preso ao forro (3,0 m − 5 mm do aro = 2,995 m), não no piso', () => {
    const store = projetoDeTeste();
    const componente = inserir(store);
    expect(componente.familyId).toBe('fam_luz_spot_embutir');
    expect(componente.z).toBe(2.995);
  });

  it('a arandela de parede fica na altura da família (hInst 1,9 m), com z relativo ao nível em 0', () => {
    const store = projetoDeTeste();
    const componente = inserir(store, 'fam_luminaria_arandela');
    expect(componente.familyId).toBe('fam_luminaria_arandela');
    expect(componente.z).toBe(0);
    const caixa = resolverComponente(store.project, componente).caixaCorpos;
    expect(caixa).toBeTruthy();
    expect(caixa!.min[2]).toBeCloseTo(1.9, 6);
  });
});
