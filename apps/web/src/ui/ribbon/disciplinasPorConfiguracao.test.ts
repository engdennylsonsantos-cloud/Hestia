import { ProjectStore, createEmptyProject, disciplineOfElement, familiaDaBiblioteca, makeWall, planTonesOf, planViewsOf, sheetOf, type Component, type Project } from '@hestia/model';
import { listarProximosPassos } from '@hestia/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { disciplinaParaTracar } from '../../editor/disciplinaDoTraco.ts';
import { ofertarMudancaDeDisciplina, useOfertaDisciplina } from '../../editor/ofertaDisciplina.ts';
import { gruposDeVistas } from '../../editor/sheetInsertSources.ts';
import { addSheetAction } from '../../editor/sheetActions.ts';
import { addViewsAction } from '../../editor/sheetInsert.ts';
import { disciplinasComPlanta, nomeDaPlantaDaDisciplina, planejarPlantaDaDisciplina, plantaExistente } from './plantaDaDisciplina.ts';

/*
 * Contrato das disciplinas por CONFIGURAÇÃO (0.2.9): uma disciplina criada pelo usuário no gerenciador ("Gás") ganha os mesmos recursos das
 * embutidas, sem código por disciplina: planta em 1 clique (com as demais esmaecidas e o filtro de sistemas), oferta "Mudar para",
 * aviso ao traçar rede, pranchas e listas, e o guia (próximo passo).
 */

const comp = (id: string, familyId: string): Component =>
  ({ id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' }) as unknown as Component;

/** Projeto com a disciplina "Gás" criada como o usuário faz: disciplina nova + a categoria de peça "gas" remapeada para ela. */
function projetoComGas(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t'));
  s.exec({ type: 'addProjectDiscipline', discipline: { id: 'gas', name: 'Gás', color: '#e0a800' } });
  s.exec({ type: 'setCategoryDiscipline', category: 'peca:gas', discipline: 'gas' });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 3 }) });
  // Famílias em uso no projeto (é delas que o filtro de sistemas derivado lê os domínios): gás, água fria e eletroduto.
  for (const id of ['fam_gas_registro', 'fam_tubo_agua_fria', 'fam_eletroduto_rigido']) s.exec({ type: 'upsertFamily', family: familiaDaBiblioteca(id)! });
  return s;
}

const NIVEL = 'lv_0';

describe('disciplina criada pelo usuário = mesmos recursos das embutidas', () => {
  beforeEach(() => useOfertaDisciplina.getState().limpar());

  it('aparece na lista de plantas em 1 clique junto com as embutidas (menos Arquitetura)', () => {
    const p = projetoComGas().project;
    expect(disciplinasComPlanta(p).map((d) => d.id)).toEqual(['estrutura', 'hidrossanitario', 'eletrico', 'hvac', 'gas']);
  });

  it('planta em 1 clique: nome com o nome da disciplina, disciplina da planta, tons esmaecidos e filtro de sistemas', () => {
    const s = projetoComGas();
    const plano = planejarPlantaDaDisciplina(s.project, NIVEL, 'gas', 'pv_gas')!;
    expect(plano).toMatchObject({ criada: true, plantaId: 'pv_gas', nome: `${s.project.levels[0]!.name} - Gás` });
    for (const plan of plano.novas) s.exec({ type: 'addPlanView', plan });
    const planta = planViewsOf(s.project).find((v) => v.id === 'pv_gas')!;
    expect(planta.discipline).toBe('gas');
    // A disciplina do usuário é normal; as demais (embutidas) ficam em meio-tom, como nas embutidas.
    const tons = planTonesOf(planta, s.project);
    expect(tons.gas).toBe('normal');
    expect(tons.arquitetura).toBe('halftone');
    // Filtro derivado da configuração: a rede de gás fica normal, os outros sistemas (água, elétrico) somem.
    expect(planta.sistemas?.['dominio:gas']).toBeUndefined();
    expect(planta.sistemas?.['dominio:agua_fria']?.oculto).toBe(true);
    expect(planta.sistemas?.['dominio:eletroduto']?.oculto).toBe(true);
    // Idempotente: repetir reabre.
    expect(planejarPlantaDaDisciplina(s.project, NIVEL, 'gas', 'outro')).toMatchObject({ criada: false, plantaId: 'pv_gas', novas: [] });
    expect(plantaExistente(s.project, NIVEL, 'gas')?.id).toBe('pv_gas');
  });

  it('o filtro padrão das embutidas continua o mesmo e disciplina inexistente devolve null', () => {
    const p = projetoComGas().project;
    expect(planejarPlantaDaDisciplina(p, NIVEL, 'eletrico', 'x')!.novas[0]!.sistemas?.['dominio:agua_fria']?.oculto).toBe(true);
    expect(planejarPlantaDaDisciplina(p, NIVEL, 'nao-existe')).toBeNull();
    expect(nomeDaPlantaDaDisciplina('Térreo', 'gas', p)).toBe('Térreo - Gás');
  });

  it('as peças de gás pertencem à disciplina Gás (e continuam de hidrossanitário num projeto sem o remapeamento)', () => {
    const s = projetoComGas();
    const peca = comp('g1', 'fam_gas_registro');
    expect(disciplineOfElement(peca as never, s.project)).toBe('gas');
    expect(disciplineOfElement(peca as never, createEmptyProject('t'))).toBe('hidrossanitario');
  });

  it('oferta "Mudar para <disciplina>" vale para a disciplina do projeto, não para inexistente nem para geral', () => {
    const p = projetoComGas().project;
    ofertarMudancaDeDisciplina('gas', 'aviso', ['g1'], p);
    expect(useOfertaDisciplina.getState().oferta).toEqual({ disciplina: 'gas', mensagem: 'aviso', ids: ['g1'] });
    ofertarMudancaDeDisciplina('geral', 'aviso', [], p);
    expect(useOfertaDisciplina.getState().oferta).toBeNull();
    ofertarMudancaDeDisciplina('gas', 'aviso', [], createEmptyProject('t'));
    expect(useOfertaDisciplina.getState().oferta).toBeNull();
  });

  it('o aviso ao traçar rede segue o remapeamento: tubo mandado para a disciplina Gás avisa Gás na planta de arquitetura', () => {
    const s = projetoComGas();
    s.exec({ type: 'setCategoryDiscipline', category: 'plumbingFixture', discipline: 'gas' });
    const st = { minhaDisciplina: null, view: 'plan', levelId: NIVEL, planKind: 'floor', planViewId: null } as const;
    expect(disciplinaParaTracar('tubo', st, s.project)).toBe('gas');
    // premissa atualizada (decisão 0063 / dono 10/12): a disciplina é a da vista (Level.discipline), não a de sessão.
    s.exec({ type: 'setLevelDiscipline', levelId: NIVEL, discipline: 'gas' });
    expect(disciplinaParaTracar('tubo', { ...st, minhaDisciplina: null }, s.project)).toBeNull();
  });

  it('pranchas e listas: a planta da disciplina entra em "Inserir vistas" e na prancha com o planId', () => {
    const s = projetoComGas();
    for (const plan of planejarPlantaDaDisciplina(s.project, NIVEL, 'gas', 'pv_gas')!.novas) s.exec({ type: 'addPlanView', plan });
    const fontes = gruposDeVistas(s.project, 'pt').find((g) => g.tipo === 'plan')!.fontes;
    expect(fontes.map((f) => f.key)).toContain('pv:pv_gas');
    expect(fontes.find((f) => f.key === 'pv:pv_gas')!.label).toContain('Gás');
    const prancha = addSheetAction(s);
    addViewsAction(s, prancha, [{ view: { kind: 'plan', levelId: NIVEL, planId: 'pv_gas' }, scale: 50 }]);
    expect(sheetOf(s.project, prancha)!.viewports[0]!.view).toEqual({ kind: 'plan', levelId: NIVEL, planId: 'pv_gas' });
  });

  it('guia: sem peças pede as peças da disciplina; com peça e aviso aponta a rede; some quando nada falta', () => {
    const s = projetoComGas();
    const ctx = { disciplina: 'gas', nivelId: NIVEL };
    const sem = listarProximosPassos(s.project, ctx);
    expect(sem[0]).toMatchObject({ chave: 'disc.gas.sem_pecas', disciplina: 'gas', texto: 'Coloque as peças de Gás.' });
    s.exec({ type: 'addComponent', component: comp('g1', 'fam_gas_registro') });
    const com = listarProximosPassos(s.project, ctx);
    expect(com.some((x) => x.chave === 'disc.gas.sem_pecas')).toBe(false);
    // O passo pode ser ignorado como os das embutidas.
    s.exec({ type: 'setProximoPassoIgnorado', chave: 'disc.gas.sem_pecas', ignorar: true });
    expect(listarProximosPassos(createEmptyProject('t') as Project, ctx).every((x) => x.disciplina !== 'gas')).toBe(true);
  });
});
