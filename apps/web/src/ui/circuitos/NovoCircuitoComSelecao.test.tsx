import { FAMILIA_ARMARIO, ID_QUADRO_ELETRICO, ProjectStore, createEmptyProject, familiaDaBiblioteca, type Component, type Id, type Project } from '@hestia/model';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { criarCircuitoDaSelecao, NovoCircuitoComSelecao, pontosEletricosDaSelecao } from './NovoCircuitoComSelecao.tsx';

/*
 * Ficha M52: "Novo circuito com a seleção" também na barra de propriedades. Só aparece com ponto elétrico na seleção; peça que
 * não é ponto (parede, quadro) não entra no circuito e é contada como ignorada. Valores de partida são os das notas (a conferir).
 */

const FAMILIAS = ['fam_tomada_2p_t', 'fam_luminaria_spot_embutido', ID_QUADRO_ELETRICO, FAMILIA_ARMARIO.id];

function loja(luzes: number, tomadas: number): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t') as Project);
  for (const fid of FAMILIAS) {
    const f = fid === FAMILIA_ARMARIO.id ? FAMILIA_ARMARIO : familiaDaBiblioteca(fid);
    s.exec({ type: 'upsertFamily', family: structuredClone(f!) });
  }
  const add = (id: string, familyId: string): void =>
    void s.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' } as unknown as Component });
  for (let i = 0; i < luzes; i++) add(`l${i}`, 'fam_luminaria_spot_embutido');
  for (let i = 0; i < tomadas; i++) add(`t${i}`, 'fam_tomada_2p_t');
  add('arm', FAMILIA_ARMARIO.id);
  add('qd', ID_QUADRO_ELETRICO);
  return s;
}

const render = (s: ProjectStore, ids: readonly Id[]): string => renderToStaticMarkup(createElement(NovoCircuitoComSelecao, { ids, alvo: s }));

describe('M52: novo circuito com a seleção na barra de propriedades', () => {
  it('a seção só aparece quando a seleção tem ponto elétrico', () => {
    const s = loja(1, 1);
    expect(render(s, ['arm'])).toBe('');
    expect(render(s, ['qd'])).toBe('');
    expect(render(s, [])).toBe('');
    expect(render(s, ['arm', 'nada'])).toBe('');

    const html = render(s, ['t0', 'arm']);
    expect(html).toContain('Novo circuito com a seleção');
    expect(html).toContain('p-circ-novo-tipo');
    for (const tipo of ['Iluminação', 'Tomadas de uso geral', 'Tomadas de uso específico', 'Alarme', 'Iluminação de emergência']) {
      expect(html).toContain(tipo);
    }
  });

  it('a seleção filtra: luminária e tomada valem; quadro, armário e id inexistente não', () => {
    const s = loja(1, 1);
    expect(pontosEletricosDaSelecao(s.project, ['l0', 't0', 'arm', 'qd', 'nada'])).toEqual(['l0', 't0']);
  });

  it('cria o circuito só com os pontos elétricos, numa transação, e conta as peças ignoradas', () => {
    const s = loja(0, 2);
    const r = criarCircuitoDaSelecao(s, 'tomadas_uso_geral', ['t0', 'arm', 't1']);
    expect(r).toMatchObject({ atribuidos: 2, ignorados: 1 });
    const c = s.project.circuitosEletricos![r!.circuitoId]!;
    expect(c).toMatchObject({ nome: 'C1', tipo: 'tomadas_uso_geral', tensao: 127 });
    expect(c.pontos.map((p) => p.componenteId)).toEqual(['t0', 't1']);
    expect(c.pontos.map((p) => p.potenciaVA)).toEqual([100, 100]);
    s.undo();
    expect(Object.keys(s.project.circuitosEletricos ?? {})).toHaveLength(0);
  });

  it('sem nenhum ponto elétrico não cria circuito vazio', () => {
    const s = loja(0, 0);
    expect(criarCircuitoDaSelecao(s, 'iluminacao', ['arm', 'qd'])).toBeNull();
    expect(Object.keys(s.project.circuitosEletricos ?? {})).toHaveLength(0);
  });
});
