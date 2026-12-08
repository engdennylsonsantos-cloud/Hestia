import { createEmptyProject, familiaDaBiblioteca, makeRoom, makeWall, ProjectStore, type CircuitoEletrico, type Component, type Project, type TipoCircuito } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { ambienteMolhado, limitesDoCircuito, textoDoAvisoLimite, verificarLimitesDeCircuitos } from './limitesCircuito.ts';

/*
 * Limites de circuito (ficha M52): avisos por nota de projeto. Cozinha (0..4 x 0..3) e Sala (6..10 x 0..3), cada uma num anel de
 * paredes; tomadas dentro de cada uma. Os limites padrão: iluminação 10, tomadas 6, uso específico 1, separar molhados ligado.
 */

const comp = (id: string, familyId: string, x: number, y: number): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x, y, z: 0, rotation: 0, mirrored: false, mark: id,
});

function anel(s: ProjectStore, prefixo: string, x0: number, y0: number, x1: number, y1: number): void {
  const pts = [{ x: x0, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 }, { x: x1, y: y0 }];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    s.exec({ type: 'addWall', wall: makeWall({ id: `${prefixo}_${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b, locationLine: 'finishInterior' }) });
  });
}

/** Cena com `n` tomadas na cozinha (ids tc0..) e `m` na sala (ts0..). */
function cena(n: number, m: number): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t'));
  anel(s, 'wc', 0, 0, 4, 3);
  anel(s, 'ws', 6, 0, 10, 3);
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'rc', levelId: 'lv_0', name: 'Cozinha', number: '1', point: { x: 2, y: 1.5 } }) });
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'rs', levelId: 'lv_0', name: 'Sala', number: '2', point: { x: 8, y: 1.5 } }) });
  for (const f of ['fam_tomada_2p_t', 'fam_luminaria_spot_embutido']) s.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(f)!) });
  for (let i = 0; i < n; i++) s.exec({ type: 'addComponent', component: comp(`tc${i}`, 'fam_tomada_2p_t', 1 + i * 0.1, 1) });
  for (let i = 0; i < m; i++) s.exec({ type: 'addComponent', component: comp(`ts${i}`, 'fam_tomada_2p_t', 7 + i * 0.1, 1) });
  return s;
}

function circuito(s: ProjectStore, id: string, tipo: TipoCircuito, pontos: string[]): void {
  const c: CircuitoEletrico = { id, nome: id, tipo, tensao: 127, cor: '#1c7ed6', pontos: pontos.map((componenteId) => ({ componenteId, potenciaVA: 100 })), tipoManual: true };
  s.exec({ type: 'addCircuitoEletrico', circuito: c });
}

const codigos = (p: Project): string[] => verificarLimitesDeCircuitos(p).map((a) => a.codigo);

describe('M52: limites de circuito', () => {
  it('circuito dentro dos limites não avisa', () => {
    const s = cena(0, 3);
    circuito(s, 'c1', 'tomadas_uso_geral', ['ts0', 'ts1', 'ts2']);
    expect(codigos(s.project)).toEqual([]);
  });

  it('muitos_pontos: tomadas acima do limite, e subir a nota apaga o aviso', () => {
    const s = cena(0, 7);
    circuito(s, 'c1', 'tomadas_uso_geral', ['ts0', 'ts1', 'ts2', 'ts3', 'ts4', 'ts5', 'ts6']);
    const a = verificarLimitesDeCircuitos(s.project);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ codigo: 'muitos_pontos', circuitoId: 'c1', valor: 7, limite: 6, elementId: 'ts6' });
    s.exec({ type: 'setNotaProjeto', chave: 'circuito.maxPontosTug', valor: 7 });
    expect(codigos(s.project)).toEqual([]);
  });

  it('muitos_pontos: iluminação acima do limite da nota de iluminação', () => {
    const s = cena(0, 3);
    circuito(s, 'c1', 'iluminacao', ['ts0', 'ts1', 'ts2']);
    expect(codigos(s.project)).toEqual([]);
    s.exec({ type: 'setNotaProjeto', chave: 'circuito.maxPontosIluminacao', valor: 2 });
    expect(codigos(s.project)).toEqual(['muitos_pontos']);
  });

  it('uso_especifico_com_varios_pontos: dois pontos avisam; subir circuito.maxPontosTue para 2 apaga', () => {
    const s = cena(0, 2);
    circuito(s, 'c1', 'tomadas_uso_especifico', ['ts0', 'ts1']);
    expect(codigos(s.project)).toEqual(['uso_especifico_com_varios_pontos']);
    s.exec({ type: 'setNotaProjeto', chave: 'circuito.maxPontosTue', valor: 2 });
    expect(codigos(s.project)).toEqual([]);
  });

  it('alarme e emergência não têm limite de pontos', () => {
    const s = cena(0, 4);
    circuito(s, 'c1', 'alarme', ['ts0', 'ts1', 'ts2']);
    circuito(s, 'c2', 'emergencia', ['ts3']);
    expect(codigos(s.project)).toEqual([]);
  });

  it('molhado_misturado: tomadas da cozinha com tomadas da sala no mesmo circuito', () => {
    const s = cena(1, 1);
    circuito(s, 'c1', 'tomadas_uso_geral', ['tc0', 'ts0']);
    const a = verificarLimitesDeCircuitos(s.project);
    expect(a.map((x) => x.codigo)).toEqual(['molhado_misturado']);
    expect(a[0]!.elementId).toBe('tc0');
  });

  it('molhado: só cozinha ou só sala não avisa; nota separarMolhados = 0 desliga', () => {
    const s = cena(2, 1);
    circuito(s, 'c1', 'tomadas_uso_geral', ['tc0', 'tc1']);
    circuito(s, 'c2', 'tomadas_uso_geral', ['ts0']);
    expect(codigos(s.project)).toEqual([]);
    s.exec({ type: 'removeCircuitoEletrico', id: 'c2' });
    s.exec({ type: 'assignPontoCircuito', circuitoId: 'c1', ponto: { componenteId: 'ts0', potenciaVA: 100 } });
    expect(codigos(s.project)).toEqual(['molhado_misturado']);
    s.exec({ type: 'setNotaProjeto', chave: 'circuito.separarMolhados', valor: 0 });
    expect(codigos(s.project)).toEqual([]);
  });

  it('ponto sem espaço definido não conta para o aviso de molhado', () => {
    const s = cena(1, 0);
    s.exec({ type: 'addComponent', component: comp('solto', 'fam_tomada_2p_t', 20, 20) });
    circuito(s, 'c1', 'tomadas_uso_geral', ['tc0', 'solto']);
    expect(codigos(s.project)).toEqual([]);
  });

  it('dispositivos da mesma caixa em circuitos diferentes: nenhum aviso', () => {
    const s = cena(0, 2);
    s.exec({ type: 'addComponent', component: comp('i1', 'fam_tomada_2p_t', 7, 1) });
    circuito(s, 'c1', 'tomadas_uso_geral', ['ts0']);
    circuito(s, 'c2', 'iluminacao', ['i1']);
    expect(codigos(s.project)).toEqual([]);
  });

  it('limitesDoCircuito filtra por circuito e o texto cita o limite', () => {
    const s = cena(0, 3);
    circuito(s, 'c1', 'tomadas_uso_especifico', ['ts0', 'ts1']);
    circuito(s, 'c2', 'tomadas_uso_geral', ['ts2']);
    expect(limitesDoCircuito(s.project, 'c2')).toEqual([]);
    const a = limitesDoCircuito(s.project, 'c1');
    expect(textoDoAvisoLimite(a[0]!)).toBe('Uso específico com mais de 1 ponto (2).');
    expect(limitesDoCircuito(s.project, 'nada')).toEqual([]);
  });

  it('ambienteMolhado reconhece cozinha e serviço sem acento nem caixa', () => {
    expect(ambienteMolhado('Cozinha')).toBe(true);
    expect(ambienteMolhado('ÁREA DE SERVIÇO')).toBe(true);
    expect(ambienteMolhado('Sala')).toBe(false);
  });
});
