import { createEmptyProject, familiaDaBiblioteca, type CircuitoEletrico, type Component, type Familia, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { conferirEletrica, contarAvisos, textoDoContador } from './conferirEletrica.ts';

/*
 * Ficha M58: a lista única junta diagnóstico elétrico, rede física, limites e comandos, sem duplicar, ordenada por gravidade,
 * e responde às notas de projeto. Só avisos.
 */

const IDS = ['fam_quadro_distribuicao_eletrico', 'fam_caixa_4x2', 'fam_tomada_2p_t', 'fam_luminaria_spot_embutido'];
const FAMILIAS: Familia[] = IDS.map((id) => structuredClone(familiaDaBiblioteca(id)!));
const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra,
});
const circ = (id: string, pontos: string[], extra: Partial<CircuitoEletrico> = {}): CircuitoEletrico => ({
  id, nome: id, tipo: 'tomadas_uso_geral', tensao: 127, cor: '#1c7ed6', pontos: pontos.map((componenteId) => ({ componenteId, potenciaVA: 100 })), ...extra,
});
function projeto(els: Component[], cs: CircuitoEletrico[], extra: Partial<Project> = {}): Project {
  return {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    elements: Object.fromEntries(els.map((e) => [e.id, e])),
    circuitosEletricos: Object.fromEntries(cs.map((c) => [c.id, c])),
    ...extra,
  };
}
const codigos = (p: Project): string[] => conferirEletrica(p).map((i) => i.codigo);

describe('M58: conferir elétrica', () => {
  it('projeto vazio não tem itens', () => {
    expect(conferirEletrica(projeto([], []))).toEqual([]);
    expect(textoDoContador([])).toBe('Sem avisos');
  });

  it('tomada sem caixa, circuito sem quadro e luminária sem comando: 3 avisos, cada um com elemento', () => {
    const p = projeto([comp('t1', 'fam_tomada_2p_t'), comp('l1', 'fam_luminaria_spot_embutido')], [circ('C1', ['t1'], { quadroId: undefined })]);
    const itens = conferirEletrica(p);
    const cod = itens.map((i) => i.codigo);
    expect(cod).toContain('dispositivo_sem_caixa');
    expect(cod).toContain('circuito_sem_quadro');
    expect(cod).toContain('luminaria_sem_comando');
    expect(itens.filter((i) => i.gravidade === 'aviso').every((i) => i.elementId !== undefined)).toBe(true);
    expect(contarAvisos(itens)).toBeGreaterThanOrEqual(3);
  });

  it('corrigir o problema o faz sumir: a tomada em caixa tira o aviso de caixa', () => {
    const sem = projeto([comp('t1', 'fam_tomada_2p_t')], []);
    expect(codigos(sem)).toContain('dispositivo_sem_caixa');
    const com = projeto([comp('t1', 'fam_tomada_2p_t', { caixaId: 'cx' }), comp('cx', 'fam_caixa_4x2')], []);
    expect(codigos(com)).not.toContain('dispositivo_sem_caixa');
  });

  it('sem duplicar: o mesmo (código, elemento, circuito) aparece uma vez', () => {
    const p = projeto([comp('t1', 'fam_tomada_2p_t')], [circ('C1', ['t1'], { quadroId: undefined })]);
    const chaves = conferirEletrica(p).map((i) => `${i.codigo}|${i.elementId}|${i.circuitoId}`);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it('limite de pontos vem da nota e some ao subir o limite', () => {
    const els = [0, 1, 2].map((i) => comp(`t${i}`, 'fam_tomada_2p_t', { caixaId: 'cx' }));
    const base = projeto([...els, comp('cx', 'fam_caixa_4x2')], [circ('C1', ['t0', 't1', 't2'], { quadroId: undefined })]);
    const baixo = { ...base, notasProjeto: { 'circuito.maxPontosTug': { valor: 2 } } };
    expect(codigos(baixo)).toContain('muitos_pontos');
    expect(codigos(base)).not.toContain('muitos_pontos');
  });

  it('ordena por gravidade: erro, aviso e informação', () => {
    const p = projeto([comp('t1', 'fam_tomada_2p_t'), comp('cx', 'fam_caixa_4x2')], []);
    const g = conferirEletrica(p).map((i) => i.gravidade);
    const rank = { erro: 0, aviso: 1, info: 2 } as const;
    expect(g.map((x) => rank[x])).toEqual([...g.map((x) => rank[x])].sort((a, b) => a - b));
  });

  it('o contador diz 1 aviso, N avisos e não conta informação', () => {
    expect(textoDoContador([{ codigo: 'a', gravidade: 'aviso', texto: '' }])).toBe('1 aviso');
    expect(textoDoContador([{ codigo: 'a', gravidade: 'aviso', texto: '' }, { codigo: 'b', gravidade: 'erro', texto: '' }])).toBe('2 avisos');
    expect(textoDoContador([{ codigo: 'c', gravidade: 'info', texto: '' }])).toBe('Sem avisos');
  });
});
