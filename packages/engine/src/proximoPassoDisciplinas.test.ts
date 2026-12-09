import { ProjectStore, createEmptyProject, familiaDaBiblioteca, makeWall, comandosDoPresetPreventivo, type Component } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { listarProximosPassos } from './proximoPasso.ts';

/* Próximo passo para disciplinas por configuração: regras genéricas e o preventivo configurado. */

const comp = (id: string, familyId: string): Component =>
  ({ id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' }) as unknown as Component;

function projeto(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t'));
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 3 }) });
  s.exec({ type: 'addProjectDiscipline', discipline: { id: 'gas', name: 'Gás' } });
  return s;
}

describe('próximo passo genérico', () => {
  it('disciplina do projeto sem peças pede as peças; HVAC (sem regra própria) também', () => {
    const s = projeto();
    expect(listarProximosPassos(s.project, { disciplina: 'gas', nivelId: 'lv_0' })[0]).toMatchObject({ chave: 'disc.gas.sem_pecas', textoChave: 'disc_sem_pecas', args: { disciplina: 'Gás' }, disciplina: 'gas', acao: { tipo: 'botao', alvo: 'componentLibrary' } });
    expect(listarProximosPassos(s.project, { disciplina: 'hvac', nivelId: 'lv_0' })[0]).toMatchObject({ chave: 'disc.hvac.sem_pecas', args: { disciplina: 'HVAC' } });
  });

  it('com peças da disciplina o pedido some; disciplina inexistente não gera passo', () => {
    const s = projeto();
    s.exec({ type: 'setCategoryDiscipline', category: 'peca:gas', discipline: 'gas' });
    s.exec({ type: 'upsertFamily', family: familiaDaBiblioteca('fam_gas_registro')! });
    s.exec({ type: 'addComponent', component: comp('g1', 'fam_gas_registro') });
    const passos = listarProximosPassos(s.project, { disciplina: 'gas', nivelId: 'lv_0' });
    expect(passos.some((x) => x.chave === 'disc.gas.sem_pecas')).toBe(false);
  });

  it('disciplina que não existe no projeto recebe só as regras gerais', () => {
    const s = projeto();
    expect(listarProximosPassos(s.project, { disciplina: 'nao-existe', nivelId: 'lv_0' }).some((x) => x.chave.startsWith('disc.'))).toBe(false);
  });

  it('o contexto da disciplina Preventivo roda as regras do preventivo (e o projeto sem planta sugere preparar)', () => {
    const s = projeto();
    for (const c of comandosDoPresetPreventivo(s.project)) s.exec(c);
    const passos = listarProximosPassos(s.project, { disciplina: 'preventivo', nivelId: 'lv_0' });
    expect(passos.some((x) => x.chave === 'inc.preparar')).toBe(true);
    expect(passos.some((x) => x.chave.startsWith('disc.'))).toBe(false);
  });
});
