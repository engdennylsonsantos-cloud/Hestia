import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, SchemaError, createEmptyProject, migrateProject, validateProject, type Command, type Component, type Project } from './index.ts';
import { ProjectStore } from './history.ts';
import { makeWall } from './wall.ts';
import { ID_VISTA_3D_PADRAO } from './mep029Commands.ts';
import { TIPOS_CIRCUITO } from './circuitosEletricos.ts';
import { familiaDaBiblioteca } from './familia/index.ts';

/*
 * Ficha M00 (esquema 37): ida e volta de cada comando novo (cada um desfaz em UM passo), validação, limpeza ao excluir e migração.
 */

const comp = (id: string, extra: Partial<Component> = {}): Component =>
  ({ id, kind: 'component', familyId: 'fam_tomada', typeId: familiaDaBiblioteca('fam_tomada')!.tipos[0]!.id, levelId: 'lv_0', order: 0, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: id, ...extra }) as Component;

function cena(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('t'));
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }) });
  s.exec({ type: 'addOpening', opening: { id: 'd1', kind: 'door', typeId: 'ot_p80', hostId: 'w1', offset: 2, flipHand: false, flipFacing: false, sillOverride: null, mark: '' } });
  s.exec({ type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca('fam_tomada')!) });
  for (const id of ['i1', 'l1', 'l2', 'cx1', 'cx2', 't1']) s.exec({ type: 'addComponent', component: comp(id) });
  s.exec({
    type: 'addCircuitoEletrico',
    circuito: { id: 'c1', nome: 'C1', tipo: 'iluminacao', tensao: 127, cor: '#1c7ed6', tipoManual: true, notas: '', pontos: [] },
  });
  return s;
}

/** Executa o comando, confere o efeito e que 1 undo volta ao projeto de antes e 1 redo ao de depois. */
function idaEVolta(s: ProjectStore, c: Command, confere: (p: Project) => void): void {
  const antes = JSON.stringify(s.project);
  s.exec(c);
  confere(s.project);
  const depois = JSON.stringify(s.project);
  s.undo();
  expect(JSON.stringify(s.project)).toBe(antes);
  s.redo();
  expect(JSON.stringify(s.project)).toBe(depois);
}

const cmdLuz = { id: 'k1', interruptorId: 'i1', luminariaIds: ['l1', 'l2'], tipo: 'simples' as const };
const rota = { id: 'r1', nivelId: 'lv_0', nome: 'Rota 1', pontos: [[0, 0], [1000, 0]] as [number, number][], saidaId: 'd1' };

describe('M00: tipos de circuito', () => {
  it('alarme e emergência são tipos válidos', () => {
    expect(TIPOS_CIRCUITO).toContain('alarme');
    expect(TIPOS_CIRCUITO).toContain('emergencia');
    const s = cena();
    s.exec({ type: 'updateCircuitoEletrico', id: 'c1', patch: { tipo: 'alarme' } });
    expect(s.project.circuitosEletricos!.c1!.tipo).toBe('alarme');
  });
});

describe('M00: ida e volta de cada comando', () => {
  it('setTipoTubulacaoEdicao grava, restaura (null) e some do arquivo quando vazio', () => {
    const s = cena();
    idaEVolta(s, { type: 'setTipoTubulacaoEdicao', tipoId: 'tt_x', edicao: { regras: { tubo: 'fam_a' }, faixas: [{ dnMin: 20, dnMax: 32, regras: { luva: 'fam_b' } }], declividadePadrao: 1, comprimentoBarra: { padrao: 6000 } } },
      (p) => expect(p.tiposTubulacaoEdicoes!.tt_x!.regras).toEqual({ tubo: 'fam_a' }));
    s.exec({ type: 'setTipoTubulacaoEdicao', tipoId: 'tt_x', edicao: { declividadePadrao: 2 } });
    idaEVolta(s, { type: 'setTipoTubulacaoEdicao', tipoId: 'tt_x', edicao: null }, (p) => expect('tiposTubulacaoEdicoes' in p).toBe(false));
  });

  it('setNotaProjeto e resetNotaProjeto', () => {
    const s = cena();
    idaEVolta(s, { type: 'setNotaProjeto', chave: 'altura.tomadaBaixa', valor: 400, conferidoPor: 'Eng', conferidoEm: '2026-12-01' },
      (p) => expect(p.notasProjeto).toEqual({ 'altura.tomadaBaixa': { valor: 400, conferidoPor: 'Eng', conferidoEm: '2026-12-01' } }));
    s.exec({ type: 'setNotaProjeto', chave: 'altura.tomadaBaixa', valor: 400 });
    idaEVolta(s, { type: 'resetNotaProjeto', chave: 'altura.tomadaBaixa' }, (p) => expect('notasProjeto' in p).toBe(false));
  });

  it('add, update e remove do comando de iluminação', () => {
    const s = cena();
    idaEVolta(s, { type: 'addComandoEletrico', comando: cmdLuz }, (p) => expect(p.comandosEletricos!.k1).toEqual(cmdLuz));
    idaEVolta(s, { type: 'updateComandoEletrico', id: 'k1', patch: { tipo: 'paralelo', luminariaIds: ['l1'] } },
      (p) => expect(p.comandosEletricos!.k1).toMatchObject({ tipo: 'paralelo', luminariaIds: ['l1'], interruptorId: 'i1' }));
    idaEVolta(s, { type: 'removeComandoEletrico', id: 'k1' }, (p) => expect('comandosEletricos' in p).toBe(false));
  });

  it('setProximoPassoIgnorado liga e desliga sem repetir a chave', () => {
    const s = cena();
    idaEVolta(s, { type: 'setProximoPassoIgnorado', chave: 'a', ignorar: true }, (p) => expect(p.proximoPassoIgnorados).toEqual(['a']));
    s.exec({ type: 'setProximoPassoIgnorado', chave: 'a', ignorar: true });
    expect(s.project.proximoPassoIgnorados).toEqual(['a']);
    idaEVolta(s, { type: 'setProximoPassoIgnorado', chave: 'a', ignorar: false }, (p) => expect('proximoPassoIgnorados' in p).toBe(false));
  });

  it('setCaixaDoDispositivo põe e solta; várias tomadas e interruptores na mesma caixa', () => {
    const s = cena();
    idaEVolta(s, { type: 'setCaixaDoDispositivo', dispositivoId: 't1', caixaId: 'cx1' }, (p) => expect((p.elements.t1 as Component).caixaId).toBe('cx1'));
    s.exec({ type: 'setCaixaDoDispositivo', dispositivoId: 't1', caixaId: 'cx1' });
    s.exec({ type: 'setCaixaDoDispositivo', dispositivoId: 'i1', caixaId: 'cx1' });
    expect((s.project.elements.i1 as Component).caixaId).toBe('cx1');
    idaEVolta(s, { type: 'setCaixaDoDispositivo', dispositivoId: 't1', caixaId: null }, (p) => expect('caixaId' in (p.elements.t1 as Component)).toBe(false));
  });

  it('setTabelasDimensionamento e setEscolhaCircuito (limpar a escolha apaga o campo)', () => {
    const s = cena();
    idaEVolta(s, { type: 'setTabelasDimensionamento', tabelas: { disjuntoresA: [10, 16, 20], quedaMaximaPct: 4 } },
      (p) => expect(p.dimensionamentoEletrico!.tabelas).toEqual({ disjuntoresA: [10, 16, 20], quedaMaximaPct: 4 }));
    s.exec({ type: 'setEscolhaCircuito', circuitoId: 'c1', secaoMm2: 2.5, disjuntorA: 16 });
    expect(s.project.dimensionamentoEletrico!.escolhas).toEqual({ c1: { secaoMm2: 2.5, disjuntorA: 16 } });
    s.exec({ type: 'setEscolhaCircuito', circuitoId: 'c1' });
    expect(s.project.dimensionamentoEletrico!.escolhas).toBeUndefined();
    idaEVolta(s, { type: 'setTabelasDimensionamento', tabelas: null }, (p) => expect('dimensionamentoEletrico' in p).toBe(false));
  });

  it('add, update (inclusive soltar a saída) e remove da rota de fuga', () => {
    const s = cena();
    idaEVolta(s, { type: 'addRotaFuga', rota }, (p) => expect(p.rotasFuga!.r1).toEqual(rota));
    idaEVolta(s, { type: 'updateRotaFuga', id: 'r1', patch: { nome: 'Nova', saidaId: null } },
      (p) => { expect(p.rotasFuga!.r1!.nome).toBe('Nova'); expect('saidaId' in p.rotasFuga!.r1!).toBe(false); });
    idaEVolta(s, { type: 'removeRotaFuga', id: 'r1' }, (p) => expect('rotasFuga' in p).toBe(false));
  });

  it('setFiltroSistemaVista em nível, 3D padrão e corte; null remove e o campo some', () => {
    const s = cena();
    const f = { oculto: true, tom: 'halftone' as const, cor: '#ff0000' };
    idaEVolta(s, { type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'dominio:eletrico', filtro: f },
      (p) => expect(p.levels[0]!.sistemas).toEqual({ 'dominio:eletrico': f }));
    idaEVolta(s, { type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'dominio:eletrico', filtro: null },
      (p) => expect('sistemas' in p.levels[0]!).toBe(false) as unknown);
    s.exec({ type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'dominio:eletrico', filtro: f });
    idaEVolta(s, { type: 'setFiltroSistemaVista', alvo: { tipo: '3d', id: ID_VISTA_3D_PADRAO }, chave: 'circuito:c1', filtro: { tom: 'halftone' } },
      (p) => expect(p.view3d!.sistemas).toEqual({ 'circuito:c1': { tom: 'halftone' } }));
    s.exec({ type: 'setFiltroSistemaVista', alvo: { tipo: '3d', id: ID_VISTA_3D_PADRAO }, chave: 'circuito:c1', filtro: { tom: 'halftone' } });
    s.exec({ type: 'setFiltroSistemaVista', alvo: { tipo: '3d', id: ID_VISTA_3D_PADRAO }, chave: 'circuito:c1', filtro: null });
    expect(s.project.view3d?.sistemas).toBeUndefined();
  });
});

describe('M00: validação (lança em português e o projeto fica como estava)', () => {
  const erro = (s: ProjectStore, c: Command, re: RegExp): void => {
    const antes = JSON.stringify(s.project);
    expect(() => s.exec(c)).toThrow(re);
    expect(JSON.stringify(s.project)).toBe(antes);
  };
  it('recusa entradas inválidas', () => {
    const s = cena();
    erro(s, { type: 'setNotaProjeto', chave: '  ', valor: 1 }, /chave da nota/);
    erro(s, { type: 'setNotaProjeto', chave: 'a', valor: Number.NaN }, /número/);
    erro(s, { type: 'resetNotaProjeto', chave: '' }, /chave da nota/);
    erro(s, { type: 'addComandoEletrico', comando: { ...cmdLuz, interruptorId: 'nada' } }, /Interruptor inexistente/);
    erro(s, { type: 'addComandoEletrico', comando: { ...cmdLuz, luminariaIds: [] } }, /pelo menos uma luminária/);
    erro(s, { type: 'addComandoEletrico', comando: { ...cmdLuz, luminariaIds: ['l1', 'fantasma'] } }, /Luminária inexistente/);
    erro(s, { type: 'updateComandoEletrico', id: 'nao', patch: {} }, /inexistente/);
    erro(s, { type: 'removeComandoEletrico', id: 'nao' }, /inexistente/);
    erro(s, { type: 'setCaixaDoDispositivo', dispositivoId: 't1', caixaId: 'nada' }, /Caixa inexistente/);
    erro(s, { type: 'setCaixaDoDispositivo', dispositivoId: 'nada', caixaId: 'cx1' }, /Dispositivo inexistente/);
    erro(s, { type: 'setEscolhaCircuito', circuitoId: 'nada', secaoMm2: 2.5 }, /Circuito inexistente/);
    erro(s, { type: 'setEscolhaCircuito', circuitoId: 'c1', disjuntorA: -1 }, /maior que zero/);
    erro(s, { type: 'setTabelasDimensionamento', tabelas: { disjuntoresA: [] } }, /vazia/);
    erro(s, { type: 'addRotaFuga', rota: { ...rota, nivelId: 'nada' } }, /nível/);
    erro(s, { type: 'addRotaFuga', rota: { ...rota, pontos: [[0, 0]] } }, /dois pontos/);
    erro(s, { type: 'addRotaFuga', rota: { ...rota, saidaId: 't1' } }, /porta/);
    erro(s, { type: 'setFiltroSistemaVista', alvo: { tipo: 'planta', id: 'nada' }, chave: 'x', filtro: { oculto: true } }, /Planta inexistente/);
    erro(s, { type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'x', filtro: { cor: 'vermelho' } }, /#rrggbb/);
    erro(s, { type: 'setTipoTubulacaoEdicao', tipoId: 't', edicao: { faixas: [{ dnMin: 50, dnMax: 20, regras: {} }] } }, /DN máximo/);
    erro(s, { type: 'setTipoTubulacaoEdicao', tipoId: 't', edicao: { regras: { inexistente: 'x' } as never } }, /desconhecida/);
  });
});

describe('M00: excluir limpa o que apontava', () => {
  it('excluir interruptor ou todas as luminárias apaga o comando; uma luminária só sai da lista', () => {
    const s = cena();
    s.exec({ type: 'addComandoEletrico', comando: cmdLuz });
    s.exec({ type: 'deleteElements', ids: ['l1'] });
    expect(s.project.comandosEletricos!.k1!.luminariaIds).toEqual(['l2']);
    s.exec({ type: 'deleteElements', ids: ['l2'] });
    expect('comandosEletricos' in s.project).toBe(false);
    s.exec({ type: 'addComponent', component: comp('l1') });
    s.exec({ type: 'addComandoEletrico', comando: { ...cmdLuz, luminariaIds: ['l1'] } });
    s.exec({ type: 'deleteElements', ids: ['i1'] });
    expect('comandosEletricos' in s.project).toBe(false);
    s.undo();
    expect(s.project.comandosEletricos!.k1).toBeDefined();
  });

  it('excluir a caixa solta os dispositivos; excluir a porta limpa saidaId; excluir o circuito apaga a escolha; excluir o nível apaga a rota', () => {
    const s = cena();
    s.exec({ type: 'setCaixaDoDispositivo', dispositivoId: 't1', caixaId: 'cx1' });
    s.exec({ type: 'deleteElements', ids: ['cx1'] });
    expect('caixaId' in (s.project.elements.t1 as Component)).toBe(false);

    s.exec({ type: 'addRotaFuga', rota });
    s.exec({ type: 'deleteElements', ids: ['d1'] });
    expect(s.project.rotasFuga!.r1).toBeDefined();
    expect('saidaId' in s.project.rotasFuga!.r1!).toBe(false);

    s.exec({ type: 'setEscolhaCircuito', circuitoId: 'c1', secaoMm2: 4 });
    s.exec({ type: 'removeCircuitoEletrico', id: 'c1' });
    expect('dimensionamentoEletrico' in s.project).toBe(false);
  });

  it('excluir o nível apaga as rotas dele', () => {
    const s = cena();
    s.exec({ type: 'upsertLevel', level: { ...s.project.levels[0]!, id: 'lv_x', name: 'Extra', elevation: 3 } });
    s.exec({ type: 'addRotaFuga', rota: { ...rota, id: 'r2', nivelId: 'lv_x', saidaId: undefined } });
    s.exec({ type: 'deleteLevel', id: 'lv_x' });
    expect(s.project.rotasFuga?.r2).toBeUndefined();
  });
});

describe('M00: esquema 37', () => {
  const v36 = (): Record<string, unknown> => ({ ...(JSON.parse(JSON.stringify(createEmptyProject())) as Record<string, unknown>), schemaVersion: 36 });

  it('a versão atual é 37 e o projeto novo não grava nenhum campo novo', () => {
    expect(SCHEMA_VERSION).toBe(37);
    const p = createEmptyProject();
    for (const k of ['tiposTubulacaoEdicoes', 'notasProjeto', 'comandosEletricos', 'proximoPassoIgnorados', 'dimensionamentoEletrico', 'rotasFuga']) expect(k in p).toBe(false);
  });

  it('a migração 36 → 37 só troca a versão (identidade)', () => {
    const raw = v36();
    expect(JSON.stringify(migrateProject(raw))).toBe(JSON.stringify({ ...raw, schemaVersion: 37 }));
  });

  it('arquivo 36 com os campos novos abre como 37 e preserva tudo; versão futura é recusada', () => {
    const raw = { ...v36(), notasProjeto: { 'altura.tomadaBaixa': { valor: 400 } }, proximoPassoIgnorados: ['a'], rotasFuga: { r1: { id: 'r1', nivelId: 'lv_0', nome: 'R', pontos: [[0, 0], [1, 1]] } } };
    const p = migrateProject(structuredClone(raw));
    expect(p.schemaVersion).toBe(37);
    expect(p.notasProjeto).toEqual(raw.notasProjeto);
    expect(p.proximoPassoIgnorados).toEqual(['a']);
    expect(p.rotasFuga).toEqual(raw.rotasFuga);
    expect(() => migrateProject({ ...raw, schemaVersion: 38 })).toThrow(SchemaError);
  });

  it('o JSON de um projeto com todos os campos novos passa em validate e faz ida e volta', () => {
    const s = cena();
    s.exec({ type: 'setNotaProjeto', chave: 'altura.tomadaBaixa', valor: 400 });
    s.exec({ type: 'setTipoTubulacaoEdicao', tipoId: 'tt_x', edicao: { declividadePadrao: 1 } });
    s.exec({ type: 'addComandoEletrico', comando: cmdLuz });
    s.exec({ type: 'setCaixaDoDispositivo', dispositivoId: 't1', caixaId: 'cx1' });
    s.exec({ type: 'setEscolhaCircuito', circuitoId: 'c1', secaoMm2: 2.5 });
    s.exec({ type: 'addRotaFuga', rota });
    s.exec({ type: 'setFiltroSistemaVista', alvo: { tipo: 'nivel', id: 'lv_0' }, chave: 'dominio:eletrico', filtro: { oculto: true } });
    s.exec({ type: 'setProximoPassoIgnorado', chave: 'a', ignorar: true });
    const volta = migrateProject(JSON.parse(JSON.stringify(s.project)));
    expect(volta).toEqual(s.project);
    expect(validateProject(volta).filter((i) => i.severity === 'error')).toEqual([]);
  });
});
