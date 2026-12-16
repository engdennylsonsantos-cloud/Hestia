import type { NoArvore } from '@hestia/engine';
import { applyCommand, createEmptyProject, ID_VISTA_3D_PADRAO, migrateProject, type Command, type Mep029Command, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { alvoDaVistaAtiva, alvosDasPlantasDoNivel, chaveDoFiltroDoNo, chavesDaArvore, estadoDaChave, filtroDoAlvo, nomeDaVistaAtiva, planejarCopiarParaPlantas, planejarCor, planejarIsolar, planejarMeioTom, planejarMostrarTodos, planejarOcultar } from './filtroSistemasAcoes.ts';

/* Ficha M60: qual vista está ativa, o alvo do comando e o que cada botão do filtro de sistemas grava. */

const base = { view: 'plan', levelId: 'lv_0', planKind: 'floor', planViewId: null, sectionId: null, view3dViewId: null } as const;

const aplicar = (p: Project, cmds: readonly (Command | Mep029Command)[]): Project => {
  const q = structuredClone(p);
  for (const c of cmds) applyCommand(q, c);
  return q;
};

const no = (chave: string, tipo: NoArvore['tipo'], extra: Partial<NoArvore> = {}): NoArvore => ({ chave, tipo, rotulo: chave, ids: [], comprimentoM: 0, problemas: 0, codigos: [], filhos: [], ...extra });

describe('alvo da vista ativa', () => {
  it('planta padrão, planta de disciplina, corte e 3D; prancha e área não têm filtro', () => {
    expect(alvoDaVistaAtiva(base)).toEqual({ tipo: 'nivel', id: 'lv_0' });
    expect(alvoDaVistaAtiva({ ...base, planViewId: 'pv1' })).toEqual({ tipo: 'planta', id: 'pv1' });
    expect(alvoDaVistaAtiva({ ...base, view: 'section', sectionId: 's1' })).toEqual({ tipo: 'corte', id: 's1' });
    expect(alvoDaVistaAtiva({ ...base, view: '3d' })).toEqual({ tipo: '3d', id: ID_VISTA_3D_PADRAO });
    expect(alvoDaVistaAtiva({ ...base, view: '3d', view3dViewId: 'v9' })).toEqual({ tipo: '3d', id: 'v9' });
    expect(alvoDaVistaAtiva({ ...base, view: 'sheet' })).toBeNull();
    expect(alvoDaVistaAtiva({ ...base, planKind: 'area' })).toBeNull();
    expect(alvoDaVistaAtiva({ ...base, view: 'section' })).toBeNull();
  });
  it('nome da vista para o cabeçalho', () => {
    const p = createEmptyProject('t');
    const n = nomeDaVistaAtiva(p, base);
    expect(n?.tipo).toBe('planta');
    expect(n?.nome).toBe(p.levels[0]!.name);
  });
});

describe('chave do filtro de cada linha da árvore', () => {
  it('sistema gravado, circuito e domínio; o resto não tem botões', () => {
    expect(chaveDoFiltroDoNo(no('sis:abc', 'sistema'))).toBe('abc');
    expect(chaveDoFiltroDoNo(no('circ:c2', 'circuito'))).toBe('circuito:c2');
    expect(chaveDoFiltroDoNo(no('hid:esgoto', 'grupo', { dominio: 'esgoto' }))).toBe('dominio:esgoto');
    expect(chaveDoFiltroDoNo(no('sis:abc:tubo', 'grupo'))).toBeNull();
    expect(chaveDoFiltroDoNo(no('el:1', 'elemento', { elementoId: '1', dominio: 'esgoto' }))).toBeNull();
    expect(chavesDaArvore([no('raiz', 'grupo', { filhos: [no('sis:a', 'sistema'), no('circ:c', 'circuito')] })]).sort()).toEqual(['a', 'circuito:c']);
  });
});

describe('o que cada botão grava (cada gesto é uma lista de comandos para UMA transação)', () => {
  const alvo = { tipo: 'nivel', id: 'lv_0' } as const;
  const p0 = migrateProject(createEmptyProject('t'));

  it('olho: oculta e, de novo, volta a mostrar (o campo some do arquivo)', () => {
    const p1 = aplicar(p0, planejarOcultar(undefined, alvo, 'dominio:esgoto'));
    expect(filtroDoAlvo(p1, alvo)).toEqual({ 'dominio:esgoto': { oculto: true } });
    const p2 = aplicar(p1, planejarOcultar(filtroDoAlvo(p1, alvo), alvo, 'dominio:esgoto'));
    expect(filtroDoAlvo(p2, alvo)).toBeUndefined();
    expect(p2.levels[0]!.sistemas).toBeUndefined();
  });
  it('meio-tom alterna e tira o oculto; cor grava e tira', () => {
    const p1 = aplicar(p0, planejarOcultar(undefined, alvo, 'dominio:gas'));
    const p2 = aplicar(p1, planejarMeioTom(filtroDoAlvo(p1, alvo), alvo, 'dominio:gas'));
    expect(filtroDoAlvo(p2, alvo)).toEqual({ 'dominio:gas': { tom: 'halftone' } });
    const p3 = aplicar(p2, planejarCor(filtroDoAlvo(p2, alvo), alvo, 'dominio:gas', '#ff0000'));
    expect(filtroDoAlvo(p3, alvo)).toEqual({ 'dominio:gas': { tom: 'halftone', cor: '#ff0000' } });
    const p4 = aplicar(p3, planejarMeioTom(filtroDoAlvo(p3, alvo), alvo, 'dominio:gas'));
    const p5 = aplicar(p4, planejarCor(filtroDoAlvo(p4, alvo), alvo, 'dominio:gas', undefined));
    expect(filtroDoAlvo(p5, alvo)).toBeUndefined();
  });
  it('"Só este sistema": os outros em meio-tom, este normal; "Mostrar todos" apaga o filtro', () => {
    const todas = ['dominio:agua_fria', 'dominio:esgoto', 'circuito:c1'];
    const p1 = aplicar(p0, planejarIsolar(undefined, alvo, 'dominio:agua_fria', todas));
    expect(filtroDoAlvo(p1, alvo)).toEqual({ 'dominio:agua_fria': { tom: 'normal' }, 'dominio:esgoto': { tom: 'halftone' }, 'circuito:c1': { tom: 'halftone' } });
    expect(estadoDaChave(filtroDoAlvo(p1, alvo), 'dominio:esgoto')).toEqual({ oculto: false, meioTom: true });
    const p2 = aplicar(p1, planejarMostrarTodos(filtroDoAlvo(p1, alvo), alvo));
    expect(filtroDoAlvo(p2, alvo)).toBeUndefined();
  });
  it('"Copiar para as outras plantas": as outras ficam com o mesmo filtro e perdem chaves que a origem não tem', () => {
    let p = aplicar(p0, [{ type: 'addPlanView', plan: { id: 'pv1', levelId: 'lv_0', discipline: 'hidrossanitario', name: 'Hidro' } }]);
    p = aplicar(p, planejarOcultar(undefined, { tipo: 'planta', id: 'pv1' }, 'dominio:gas'));
    p = aplicar(p, planejarOcultar(undefined, alvo, 'dominio:esgoto'));
    expect(alvosDasPlantasDoNivel(p, 'lv_0', alvo)).toEqual([{ tipo: 'planta', id: 'pv1' }]);
    p = aplicar(p, planejarCopiarParaPlantas(p, alvo, 'lv_0'));
    expect(filtroDoAlvo(p, { tipo: 'planta', id: 'pv1' })).toEqual({ 'dominio:esgoto': { oculto: true } });
    expect(filtroDoAlvo(p, alvo)).toEqual({ 'dominio:esgoto': { oculto: true } });
  });
  it('projeto sem o campo abre sem filtro (migração)', () => {
    expect(filtroDoAlvo(migrateProject(createEmptyProject('t')), alvo)).toBeUndefined();
  });
});
