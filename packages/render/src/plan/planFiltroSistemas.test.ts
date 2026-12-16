import { createEmptyProject, familiaDaBiblioteca, ProjectStore, type Component } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { destaquesDeFiltroSistemas } from './planFiltroSistemas.ts';

const comp = (id: string, levelId = 'lv_0'): Omit<Component, 'order'> => ({ id, kind: 'component', familyId: 'fam_tomada', typeId: null, levelId, x: 1, y: 1, z: 0, rotation: 0, mirrored: false, mark: id });

function projeto() {
  const s = new ProjectStore(createEmptyProject('t'));
  s.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca('fam_tomada')!) });
  s.exec({ type: 'addComponent', component: comp('t1') });
  s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c2', nome: 'C2', tipo: 'tomadas_uso_geral', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 't1', potenciaVA: 600 }] } });
  return s;
}

describe('cor por sistema na planta (M60)', () => {
  it('sem filtro não gera nada', () => {
    const r = destaquesDeFiltroSistemas(projeto().project, 'lv_0', undefined, undefined);
    expect(r.fills).toEqual([]);
    expect(r.strokes).toEqual([]);
  });
  it('circuito C2 em vermelho na planta padrão: véu e contorno na cor do filtro', () => {
    const s = projeto();
    s.exec({ type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'circuito:c2', filtro: { cor: '#ff0000' } });
    const r = destaquesDeFiltroSistemas(s.project, 'lv_0', undefined, undefined);
    expect(r.fills).toHaveLength(1);
    expect(r.fills[0]!.color).toBe('#ff0000');
    expect(r.strokes.every((x) => x.color === '#ff0000')).toBe(true);
  });
  it('componente oculto na vista não é destacado', () => {
    const s = projeto();
    s.exec({ type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'circuito:c2', filtro: { cor: '#ff0000' } });
    expect(destaquesDeFiltroSistemas(s.project, 'lv_0', undefined, new Set(['t1'])).fills).toEqual([]);
  });
  it('o filtro da planta do nível não vale numa planta de disciplina com outro filtro', () => {
    const s = projeto();
    s.exec({ type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'circuito:c2', filtro: { cor: '#ff0000' } });
    s.exec({ type: 'addPlanView', plan: { id: 'pv1', levelId: 'lv_0', discipline: 'eletrico', name: 'Elétrico' } });
    expect(destaquesDeFiltroSistemas(s.project, 'lv_0', 'pv1', undefined).fills).toEqual([]);
  });
});
