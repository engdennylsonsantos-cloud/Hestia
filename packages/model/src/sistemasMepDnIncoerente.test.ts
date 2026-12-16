import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { familiaDaBiblioteca } from './familia/biblioteca/index.ts';
import { ProjectStore } from './history.ts';
import { problemasDeConexoes } from './sistemasMep.ts';
import type { Component } from './types.ts';
import { validateProject } from './validate.ts';

/* O aviso do modelo ("Modelo sem avisos") também precisa acusar DN incoerente entre tubo e porta ligada (auditoria MEP P1-4). */

const GENERICO = 'fam_tubo_esgoto';
const VASO = 'fam_vaso_sanitario';

function cenario(dn: number, typeId: string | null = null): ProjectStore {
  const store = new ProjectStore(createEmptyProject('mep-dn'));
  store.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(GENERICO)!) });
  const tubo: Component = {
    id: 't0',
    kind: 'component',
    familyId: GENERICO,
    typeId,
    levelId: 'lv_0',
    x: 0,
    y: 0,
    z: 0.2,
    rotation: 0,
    inclinacao: [0, 0],
    mirrored: false,
    values: { L: 2000, DN: dn },
    mark: '',
    order: 0,
  };
  store.exec({ type: 'addComponent', component: tubo });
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
  const porta = familiaDaBiblioteca(VASO)?.ligacoes?.find((l) => l.dominio === 'esgoto');
  if (!porta) throw new Error('vaso sem porta de esgoto');
  store.exec({ type: 'connectComponents', a: 't0', ligacaoA: 'b', b: 'vaso_1', ligacaoB: porta.id });
  return store;
}

const mensagensDeDn = (store: ProjectStore): string[] =>
  problemasDeConexoes(store.project).filter((p) => p.mensagem.startsWith('DN incoerente')).map((p) => p.mensagem);

describe('problemasDeConexoes: DN incoerente', () => {
  it('tubo DN 75 na porta DN 100 do vaso: entra na verificação do modelo (não pode mostrar "Modelo sem avisos")', () => {
    const store = cenario(75);
    const mensagens = mensagensDeDn(store);
    expect(mensagens).toHaveLength(1);
    expect(mensagens[0]).toContain('DN 75');
    expect(mensagens[0]).toContain('DN 100');
    expect(validateProject(store.project).some((i) => i.code === 'mep-conexao' && i.message.startsWith('DN incoerente'))).toBe(true);
  });

  it('tubo e porta no mesmo DN: nenhuma mensagem de DN', () => {
    expect(mensagensDeDn(cenario(100))).toEqual([]);
  });

  it('valor próprio (100) diverge do tipo selecionado (dn75): entra na verificação do modelo', () => {
    const mensagens = mensagensDeDn(cenario(100, 'dn75'));
    expect(mensagens).toHaveLength(1);
    expect(mensagens[0]).toContain('tipo selecionado é DN 75');
  });
});
