import { createEmptyProject, familiaDaBiblioteca, ID_QUADRO_ELETRICO, ProjectStore, type Component, type Id, type Project } from '@hestia/model';
import { afterEach, describe, expect, it } from 'vitest';
import { useUi } from '../../editor/state.ts';
import { iniciarPintura, pararPintura, pintarSelecionados, useCircuitoAtivo } from './circuitoAtivo.ts';
import { moverCircuitosParaQuadro, novoCircuitoComSelecao, pintarPonto, potenciaDePartida, textoDaPintura } from './circuitosAcoes.ts';
import { opcoesDeQuadro } from './CircuitosFacil.tsx';

/*
 * Ficha M52: novo circuito com a seleção, pintura de pontos, quadro e potência de partida pelas notas. Os dois circuitos de
 * partida (luz 100 VA, tomada 100 VA, uso específico 1000 VA) são os valores típicos de mercado das notas, a conferir.
 */

const FAMILIAS = ['fam_tomada_2p_t', 'fam_luminaria_spot_embutido', ID_QUADRO_ELETRICO];

function loja(nLuz: number, nTug: number): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t') as Project);
  for (const fid of FAMILIAS) s.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(fid)!) });
  const add = (id: string, familyId: string): void =>
    void s.exec({ type: 'addComponent', component: { id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' } as unknown as Component });
  for (let i = 0; i < nLuz; i++) add(`l${i}`, 'fam_luminaria_spot_embutido');
  for (let i = 0; i < nTug; i++) add(`t${i}`, 'fam_tomada_2p_t');
  add('qd', ID_QUADRO_ELETRICO);
  return s;
}

afterEach(() => {
  pararPintura();
  useCircuitoAtivo.setState({ ativo: null, pintando: false });
  useUi.setState({ selection: [] });
});

describe('M52: novo circuito com a seleção', () => {
  it('5 luminárias: circuito C1 de iluminação, 127 V, 5 pontos, 500 VA, com cor e uma só transação', () => {
    const s = loja(5, 0);
    const r = novoCircuitoComSelecao(s, 'iluminacao', ['l0', 'l1', 'l2', 'l3', 'l4']);
    expect(r).toMatchObject({ atribuidos: 5, ignorados: 0 });
    const c = s.project.circuitosEletricos![r.circuitoId]!;
    expect(c).toMatchObject({ nome: 'C1', tipo: 'iluminacao', tensao: 127, tipoManual: true });
    expect(c.pontos).toHaveLength(5);
    expect(c.pontos.reduce((t, p) => t + p.potenciaVA, 0)).toBe(500);
    expect(c.cor).toMatch(/^#/);
    s.undo();
    expect(Object.keys(s.project.circuitosEletricos ?? {})).toHaveLength(0);
  });

  it('o único quadro do projeto vira o quadro do circuito', () => {
    const s = loja(1, 0);
    const r = novoCircuitoComSelecao(s, 'iluminacao', ['l0']);
    expect(s.project.circuitosEletricos![r.circuitoId]!.quadroId).toBe('qd');
  });

  it('tipos alarme e emergência criam circuito; peça que não é ponto conta como ignorada', () => {
    const s = loja(1, 1);
    const a = novoCircuitoComSelecao(s, 'alarme', ['l0', 'qd']);
    expect(a).toMatchObject({ atribuidos: 1, ignorados: 1 });
    const e = novoCircuitoComSelecao(s, 'emergencia', ['t0']);
    expect(s.project.circuitosEletricos![e.circuitoId]!.tipo).toBe('emergencia');
    expect(s.project.circuitosEletricos![a.circuitoId]!.nome).toBe('C1');
    expect(s.project.circuitosEletricos![e.circuitoId]!.nome).toBe('C2');
  });

  it('a nota de tensão padrão e a de potência de partida mandam', () => {
    const s = loja(2, 0);
    s.exec({ type: 'setNotaProjeto', chave: 'circuito.tensaoPadrao', valor: 220 });
    s.exec({ type: 'setNotaProjeto', chave: 'circuito.potenciaPontoIluminacao', valor: 60 });
    const r = novoCircuitoComSelecao(s, 'iluminacao', ['l0', 'l1']);
    const c = s.project.circuitosEletricos![r.circuitoId]!;
    expect(c.tensao).toBe(220);
    expect(c.pontos.map((p) => p.potenciaVA)).toEqual([60, 60]);
  });
});

describe('M52: potência de partida', () => {
  it('luminária = nota de iluminação; tomada = Tug; outra peça segue o tipo do circuito', () => {
    const s = loja(1, 1);
    expect(potenciaDePartida(s.project, 'l0', 'tomadas_uso_geral')).toBe(100);
    expect(potenciaDePartida(s.project, 't0', 'iluminacao')).toBe(100);
    s.exec({ type: 'setNotaProjeto', chave: 'circuito.potenciaPontoTug', valor: 150 });
    expect(potenciaDePartida(s.project, 't0', 'iluminacao')).toBe(150);
    expect(potenciaDePartida(s.project, 'qd', 'tomadas_uso_especifico')).toBe(1000);
    expect(potenciaDePartida(s.project, undefined, 'tomadas_uso_geral')).toBe(150);
  });
});

describe('M52: pintar', () => {
  it('clicar adiciona com a potência de partida; clicar de novo retira; peça que não é ponto é ignorada', () => {
    const s = loja(0, 3);
    const c = novoCircuitoComSelecao(s, 'tomadas_uso_geral', []).circuitoId;
    expect(pintarPonto(s, c, 't0')).toBe('adicionado');
    expect(pintarPonto(s, c, 't1')).toBe('adicionado');
    expect(pintarPonto(s, c, 't2')).toBe('adicionado');
    expect(s.project.circuitosEletricos![c]!.pontos.map((p) => p.potenciaVA)).toEqual([100, 100, 100]);
    expect(pintarPonto(s, c, 't1')).toBe('retirado');
    expect(s.project.circuitosEletricos![c]!.pontos).toHaveLength(2);
    expect(pintarPonto(s, c, 'qd')).toBe('ignorado');
    expect(() => pintarPonto(s, 'nada', 't0')).toThrow(/inexistente/);
  });

  it('o texto da barra de status traz nome, pontos e VA', () => {
    const s = loja(0, 2);
    const c = novoCircuitoComSelecao(s, 'tomadas_uso_geral', ['t0', 't1']).circuitoId;
    expect(textoDaPintura(s.project, c)).toContain('Pintando C1: 2 pontos, 200 VA');
  });

  it('pintarSelecionados grava vários cliques num só passo de desfazer', () => {
    const s = loja(0, 3);
    const c = novoCircuitoComSelecao(s, 'tomadas_uso_geral', []).circuitoId;
    expect(pintarSelecionados(s, c, ['t0', 't1'])).toBeNull();
    expect(s.project.circuitosEletricos![c]!.pontos).toHaveLength(2);
    s.undo();
    expect(s.project.circuitosEletricos![c]!.pontos).toHaveLength(0);
  });

  it('com a pintura ligada, a seleção vira clique: põe e tira o ponto e zera a seleção', () => {
    const s = loja(0, 2);
    const c = novoCircuitoComSelecao(s, 'tomadas_uso_geral', []).circuitoId;
    iniciarPintura(c, s);
    expect(useCircuitoAtivo.getState()).toMatchObject({ ativo: c, pintando: true });
    useUi.setState({ selection: ['t0'] });
    expect(s.project.circuitosEletricos![c]!.pontos.map((p) => p.componenteId)).toEqual(['t0']);
    expect(useUi.getState().selection).toEqual([]);
    useUi.setState({ selection: ['t0'] });
    expect(s.project.circuitosEletricos![c]!.pontos).toHaveLength(0);
    pararPintura();
    useUi.setState({ selection: ['t1'] });
    expect(s.project.circuitosEletricos![c]!.pontos).toHaveLength(0);
    expect(useCircuitoAtivo.getState().pintando).toBe(false);
  });
});

describe('M52: quadro', () => {
  it('move vários circuitos para o quadro e "Sem quadro" limpa, numa transação', () => {
    const s = loja(2, 0);
    const a = novoCircuitoComSelecao(s, 'iluminacao', ['l0']).circuitoId;
    const b = novoCircuitoComSelecao(s, 'iluminacao', ['l1']).circuitoId;
    moverCircuitosParaQuadro(s, [a, b], undefined);
    expect(s.project.circuitosEletricos![a]!.quadroId).toBeUndefined();
    moverCircuitosParaQuadro(s, [a, b], 'qd');
    expect(s.project.circuitosEletricos![b]!.quadroId).toBe('qd');
    s.undo();
    expect(s.project.circuitosEletricos![a]!.quadroId).toBeUndefined();
  });

  it('as opções de quadro começam por "Sem quadro" e listam os quadros', () => {
    const s = loja(0, 0);
    const o = opcoesDeQuadro(s.project);
    expect(o[0]).toEqual({ valor: '', rotulo: 'Sem quadro' });
    expect(o.map((x) => x.valor as Id)).toContain('qd');
  });
});
