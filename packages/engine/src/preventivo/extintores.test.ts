import { ProjectStore, type Component, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { alturasDoExtintor, coberturaDeExtintores, verificarExtintores } from './extintores.ts';
import { casaDeTresComodos, comComponentes, componenteDeTeste } from './fixturePreventivo.ts';

/* Ficha M94: conferência de extintores. Cada código e a mudança por nota de projeto. */

const EXT = 'fam_inc_extintor_pqs';
const comNotas = (p: Project, notas: Record<string, { valor: number }>): Project => ({ ...p, notasProjeto: notas });
const codigos = (p: Project): string[] => verificarExtintores(p, 'lv_0').map((a) => a.codigo);

describe('coberturaDeExtintores', () => {
  it('1 extintor numa sala sem divisórias de porta: o ambiente do extintor fica coberto (raio 20 m), o vizinho sem porta não', () => {
    const p = comComponentes(casaDeTresComodos(), [componenteDeTeste('e1', EXT, 0.5, 0.5)]);
    const c = coberturaDeExtintores(p, 'lv_0');
    expect(c.extintores).toBe(1);
    expect(c.ambientesSem).not.toContain('r_oeste');
    expect(c.ambientesSem).toEqual(expect.arrayContaining(['r_sul', 'r_norte']));
    expect(c.percentualSem).toBeGreaterThan(40);
  });

  it('com portas que ligam tudo, o piso inteiro fica coberto no raio padrão', () => {
    const s = casaDeTresComodos({ portaDivisoriaY: 3, portaLesteX: 7 });
    const p = comComponentes(s, [componenteDeTeste('e1', EXT, 2.5, 3.5)]);
    expect(coberturaDeExtintores(p, 'lv_0').percentualSem).toBe(0);
    expect(codigos(p)).not.toContain('area_sem_cobertura');
  });

  it('raio menor nas notas de projeto: parte do piso fica sem cobertura e o aviso carrega % e ambientes', () => {
    const s = casaDeTresComodos({ portaDivisoriaY: 3, portaLesteX: 7 });
    const p = comNotas(comComponentes(s, [componenteDeTeste('e1', EXT, 0.5, 0.5)]), { 'incendio.extintor.raioCaminhamento': { valor: 5000 } });
    const aviso = verificarExtintores(p, 'lv_0').find((a) => a.codigo === 'area_sem_cobertura');
    expect(aviso).toBeDefined();
    expect(aviso!.limite).toBe(5000);
    expect(aviso!.valor).toBeGreaterThan(30);
    expect(aviso!.ambientes!.length).toBeGreaterThan(0);
  });
});

describe('verificarExtintores', () => {
  it('sem extintor nenhum: 100 % do piso sem cobertura', () => {
    const a = verificarExtintores(casaDeTresComodos().project, 'lv_0').find((x) => x.codigo === 'area_sem_cobertura');
    expect(a?.valor).toBe(100);
  });

  it('alça acima do limite: hBase 1200 e cilindro de 500 mm dão 1700 mm contra 1600', () => {
    const p = comComponentes(casaDeTresComodos(), [componenteDeTeste('e1', EXT, 2, 2, { hBase: 1200, H: 500 })]);
    const a = verificarExtintores(p, 'lv_0').find((x) => x.codigo === 'alca_acima_do_limite');
    expect(a).toMatchObject({ elementId: 'e1', valor: 1700, limite: 1600 });
    expect(alturasDoExtintor(p, p.elements.e1 as Component)).toEqual({ hBase: 1200, hAlca: 1700 });
  });

  it('o limite vem da nota: alça de 1700 passa com a nota em 1800', () => {
    const p = comNotas(comComponentes(casaDeTresComodos(), [componenteDeTeste('e1', EXT, 2, 2, { hBase: 1200, H: 500 })]), { 'incendio.extintor.alturaAlca': { valor: 1800 } });
    expect(codigos(p)).not.toContain('alca_acima_do_limite');
  });

  it('base abaixo do mínimo: hBase 50 contra 150', () => {
    const p = comComponentes(casaDeTresComodos(), [componenteDeTeste('e1', EXT, 2, 2, { hBase: 50 })]);
    expect(verificarExtintores(p, 'lv_0').find((x) => x.codigo === 'base_abaixo_do_minimo')).toMatchObject({ elementId: 'e1', valor: 50, limite: 150 });
  });

  it('padrão da família (hBase 150): sem aviso de base nem de alça', () => {
    const p = comComponentes(casaDeTresComodos(), [componenteDeTeste('e1', EXT, 2, 2)]);
    expect(codigos(p)).not.toContain('base_abaixo_do_minimo');
    expect(codigos(p)).not.toContain('alca_acima_do_limite');
  });

  it('extintor sem placa por perto avisa; com placa a menos de 1500 mm, não', () => {
    const s = casaDeTresComodos();
    const sem = comComponentes(s, [componenteDeTeste('e1', EXT, 2, 2)]);
    expect(codigos(sem)).toContain('extintor_sem_placa');
    const s2 = casaDeTresComodos();
    const com = comComponentes(s2, [componenteDeTeste('e1', EXT, 2, 2), componenteDeTeste('pl', 'fam_inc_placa_extintor', 2, 2.8)]);
    expect(codigos(com)).not.toContain('extintor_sem_placa');
    const s3 = casaDeTresComodos();
    const longe = comComponentes(s3, [componenteDeTeste('e1', EXT, 2, 2), componenteDeTeste('pl', 'fam_inc_placa_extintor', 2, 4)]);
    expect(codigos(longe)).toContain('extintor_sem_placa');
  });

  it('não lança em projeto sem ambientes nem famílias', () => {
    const s = new ProjectStore(casaDeTresComodos().project);
    expect(() => verificarExtintores(s.project, 'nivel_inexistente')).not.toThrow();
    expect(verificarExtintores(s.project, 'nivel_inexistente')).toEqual([]);
  });
});
