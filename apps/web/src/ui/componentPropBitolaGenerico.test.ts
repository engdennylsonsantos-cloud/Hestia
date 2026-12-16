import { createEmptyProject, familiaDaBiblioteca, isComponent, ProjectStore, type Component } from '@hestia/model';
import { diagnosticarRede, trechoDeTubo } from '@hestia/engine';
import { describe, expect, it } from 'vitest';
import { tipoQueMostraODn, trocarDnPeloPainel, trocarTipoPeloPainel } from './componentPropBitola.ts';

/*
 * Auditoria MEP P1-4: o tubo criado pelo Ligar usa a família genérica (`fam_tubo_esgoto`), mas a troca de DN pelo painel só funcionava
 * para famílias com tipo (Krona). Agora toda família de tubo passa pelo motor e o campo "Tipo" mostra o DN atual.
 */

const GENERICO = 'fam_tubo_esgoto';
const REDUCAO = 'fam_esgoto_reducao';

function projetoComDoisTubos(): { store: ProjectStore; t0: Component } {
  const store = new ProjectStore(createEmptyProject('bitola-generico'));
  store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(GENERICO)!) });
  const a = trechoDeTubo([0, 0, 0.5], [1, 0, 0.5], { id: GENERICO }, 100, { id: 't0', levelId: 'lv_0' })!;
  const b = trechoDeTubo([1, 0, 0.5], [2, 0, 0.5], { id: GENERICO }, 100, { id: 't1', levelId: 'lv_0' })!;
  store.exec({ type: 'addComponent', component: a });
  store.exec({ type: 'addComponent', component: b });
  store.exec({ type: 'connectComponents', a: 't0', ligacaoA: 'b', b: 't1', ligacaoB: 'a' });
  return { store, t0: store.project.elements.t0 as Component };
}

const reducoes = (store: ProjectStore): Component[] => Object.values(store.project.elements).filter(isComponent).filter((c) => c.familyId === REDUCAO);

describe('troca de bitola em tubo da família genérica (Ligar)', () => {
  it('DN 100 → 75 passa pelo motor: grava o DN e o tipo, insere a redução na ponta ligada e não deixa DN incoerente', () => {
    const { store, t0 } = projetoComDoisTubos();
    const r = trocarDnPeloPainel(store, [t0], 75);
    expect(r.tratado).toBe(true);
    expect(r.recusa).toBeUndefined();
    const depois = store.project.elements.t0 as Component;
    expect(depois.values?.DN).toBe(75);
    expect(depois.typeId).toBe('dn75');
    expect(reducoes(store).length).toBeGreaterThanOrEqual(1);
    expect(diagnosticarRede(store.project).filter((d) => d.codigo === 'incompativel' || d.codigo === 'conexao_invalida' || d.codigo === 'dn_incoerente')).toEqual([]);
    store.undo();
    expect((store.project.elements.t0 as Component).values?.DN).toBe(100);
  });

  it('campo Tipo mostra o DN atual do tubo criado sem tipo (não "Padrão da família")', () => {
    const { store, t0 } = projetoComDoisTubos();
    const familia = store.project.componentFamilies![GENERICO]!;
    expect(t0.typeId).toBeNull();
    expect(tipoQueMostraODn(store.project, familia, [t0])).toBe('dn100');
  });

  it('escolher o tipo dn75 no campo Tipo passa pelo mesmo motor e deixa DN e tipo coerentes', () => {
    const { store, t0 } = projetoComDoisTubos();
    const familia = store.project.componentFamilies![GENERICO]!;
    const r = trocarTipoPeloPainel(store, [t0], familia, 'dn75');
    expect(r.tratado).toBe(true);
    const depois = store.project.elements.t0 as Component;
    expect(depois.values?.DN).toBe(75);
    expect(depois.typeId).toBe('dn75');
    expect(tipoQueMostraODn(store.project, familia, [depois])).toBe('dn75');
  });
});
