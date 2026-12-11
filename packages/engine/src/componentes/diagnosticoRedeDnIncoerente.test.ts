import { createEmptyProject, familiaDaBiblioteca, ProjectStore, type Component } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { diagnosticarRede } from './diagnosticoRede.ts';
import { trechoDeTubo } from './orientarSegmento.ts';
import { resolverComponente } from './instancia.ts';

/*
 * DN incoerente (auditoria MEP P1-4): trocar o tipo do tubo sem passar pelo motor deixa o valor próprio e o tipo divergentes; a rede
 * também fica incoerente quando a ponta do tubo e a porta ligada estão em DNs diferentes. O diagnóstico precisa avisar nos dois casos.
 */

const GENERICO = 'fam_tubo_esgoto';
const VASO = 'fam_vaso_sanitario';

function projetoComTubo(dn: number, typeId: string | null = null): { store: ProjectStore; tubo: Component } {
  const store = new ProjectStore(createEmptyProject('dn-incoerente'));
  store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(GENERICO)!) });
  const tubo = trechoDeTubo([0, 0, 0.2], [2, 0, 0.2], { id: GENERICO }, dn, { id: 't0', levelId: 'lv_0' })!;
  store.exec({ type: 'addComponent', component: { ...tubo, typeId } });
  return { store, tubo: store.project.elements.t0 as Component };
}

function ligarVaso(store: ProjectStore): void {
  store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(VASO)!) });
  store.exec({
    type: 'addComponent',
    component: {
      id: 'vaso_1',
      kind: 'component',
      familyId: VASO,
      typeId: 'vaso360',
      levelId: 'lv_0',
      x: 3.5,
      y: 1.5,
      z: 0.6,
      rotation: 0,
      mirrored: false,
      values: { L: 360, P: 700, A: 400, hB: 200 },
      mark: 'VS-1',
    },
  });
  const porta = resolverComponente(store.project, store.project.elements.vaso_1 as Component).ligacoes?.find((l) => l.dominio === 'esgoto');
  if (!porta) throw new Error('vaso sem porta de esgoto');
  store.exec({ type: 'connectComponents', a: 't0', ligacaoA: 'b', b: 'vaso_1', ligacaoB: porta.id });
}

const incoerentes = (store: ProjectStore) => diagnosticarRede(store.project).filter((d) => d.codigo === 'dn_incoerente');

describe('diagnóstico de DN incoerente', () => {
  it('tubo DN 75 ligado à porta DN 100 do vaso: avisa a incoerência e aponta as duas pontas', () => {
    const { store } = projetoComTubo(75);
    ligarVaso(store);
    const avisos = incoerentes(store);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ elementId: 't0', ligacaoId: 'b', outroId: 'vaso_1', valor: 75, limite: 100 });
  });

  it('tubo e porta no mesmo DN: sem aviso de DN', () => {
    const { store } = projetoComTubo(100);
    ligarVaso(store);
    expect(incoerentes(store)).toEqual([]);
  });

  it('valor próprio do tubo diverge do tipo selecionado (tipo dn75, DN 100 gravado): avisa sem depender da porta', () => {
    const { store } = projetoComTubo(100, 'dn75');
    const avisos = incoerentes(store);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ elementId: 't0', valor: 100, limite: 75 });
  });
});
