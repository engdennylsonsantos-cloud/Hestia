import { createEmptyProject, familiaDaBiblioteca, makeRoom, makeWall, ProjectStore, type Component, type Familia, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { agruparConferir, conferirEletrica } from './conferirEletrica.ts';

/*
 * Vistoria elétrica 11/12 (A8): a lista repetia 15 linhas iguais sem dizer QUAL caixa/ponto. Cada aviso passa a trazer o
 * nome do elemento e o ambiente, e avisos iguais ficam agrupados numa linha com a lista de elementos.
 */

const FAMILIAS: Familia[] = ['fam_caixa_4x2', 'fam_tomada_2p_t'].map((id) => structuredClone(familiaDaBiblioteca(id)!));

const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});

function projeto(els: Component[], extra: Partial<Project> = {}): Project {
  return {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    elements: Object.fromEntries(els.map((e) => [e.id, e])),
    ...extra,
  };
}

describe('Conferir elétrica identifica e agrupa os avisos (A8)', () => {
  it('15 avisos iguais viram um grupo com os nomes de cada tomada', () => {
    const tomadas = Array.from({ length: 15 }, (_, i) => comp(`t${i}`, 'fam_tomada_2p_t', { mark: `T${i + 1}` }));
    const grupos = agruparConferir(conferirEletrica(projeto(tomadas)));
    const grupo = grupos.find((g) => g.codigo === 'dispositivo_sem_caixa')!;
    expect(grupo.itens).toHaveLength(15);
    expect(new Set(grupo.itens.map((i) => i.nome))).toEqual(new Set(tomadas.map((t) => t.mark)));
  });

  it('o aviso aponta o nome (marca) e o ambiente da peça', () => {
    const store = new ProjectStore(createEmptyProject('t'));
    for (const f of FAMILIAS) store.exec({ type: 'upsertFamily', family: structuredClone(f) });
    const lv = 'lv_0';
    store.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: lv, a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
    store.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: lv, a: { x: 4, y: 0 }, b: { x: 4, y: 4 } }) });
    store.exec({ type: 'addWall', wall: makeWall({ id: 'w3', typeId: 'wt_alv14', levelId: lv, a: { x: 4, y: 4 }, b: { x: 0, y: 4 } }) });
    store.exec({ type: 'addWall', wall: makeWall({ id: 'w4', typeId: 'wt_alv14', levelId: lv, a: { x: 0, y: 4 }, b: { x: 0, y: 0 } }) });
    store.exec({ type: 'addRoom', room: makeRoom({ id: 'r1', levelId: lv, name: 'Sala', number: '1', point: { x: 2, y: 2 } }) });
    store.exec({ type: 'addComponent', component: comp('t1', 'fam_tomada_2p_t', { x: 2, y: 2, mark: 'T1' }) });

    const item = conferirEletrica(store.project).find((i) => i.elementId === 't1' && i.codigo === 'dispositivo_sem_caixa')!;
    expect(item.nome).toBe('T1');
    expect(item.ambiente).toBe('Sala');
  });
});
