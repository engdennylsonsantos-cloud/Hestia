import { ProjectStore, createEmptyProject, sheetOf, type CircuitoEletrico, type Component, type Project } from '@hestia/model';
import { beforeEach, describe, expect, it } from 'vitest';
import { useI18n } from './i18n.ts';
import { useUi } from './state.ts';
import { addSheetAction } from './sheetActions.ts';
import { inserirDiagramaNaPrancha, pranchaDoDiagrama } from './diagramaUnifilarAcoes.ts';

/*
 * Ação "Diagrama unifilar": escolhe a prancha, grava a vista com a origem (o quadro) e desfaz num passo só. O desenho
 * não é copiado: a vista guarda apenas `kind: 'unifilar'` e o id do quadro, então acompanha os circuitos.
 */

const comp = (id: string, familyId: string, extra: Partial<Component> = {}): Component => ({
  id,
  kind: 'component',
  familyId,
  typeId: null,
  levelId: 'lv_0',
  order: 0,
  x: 0,
  y: 0,
  z: 0,
  rotation: 0,
  mirrored: false,
  mark: id,
  ...extra,
});

const circuito = (id: string, extra: Partial<CircuitoEletrico> = {}): CircuitoEletrico => ({
  id,
  nome: id.toUpperCase(),
  tipo: 'tomadas_uso_geral',
  quadroId: 'qd',
  tensao: 127,
  cor: '#d9480f',
  pontos: [],
  ...extra,
});

function projeto(): Project {
  return {
    ...createEmptyProject('t'),
    elements: {
      qd: comp('qd', 'fam_quadro_distribuicao_eletrico', { values: { posicoes: 6 } }),
      tom1: comp('tom1', 'fam_tomada_2p_t'),
    },
    circuitosEletricos: {
      cir_1: circuito('cir_1', { nome: 'C1', pontos: [{ componenteId: 'tom1', potenciaVA: 600 }] }),
      cir_2: circuito('cir_2', { nome: 'S', quadroId: undefined }),
    },
    quadrosEletricos: { qd: { id: 'qd', nome: 'QD 1A' } },
  };
}

function store(): ProjectStore {
  return new ProjectStore(projeto());
}

beforeEach(() => {
  useI18n.setState({ lang: 'pt' });
  useUi.setState({ view: 'plan', sheetId: null });
});

describe('prancha do diagrama', () => {
  it('usa a prancha pedida quando ela existe', () => {
    const s = store();
    const a = addSheetAction(s);
    const b = addSheetAction(s);
    expect(pranchaDoDiagrama(s, b)).toBe(b);
    expect(s.project.sheets?.map((x) => x.id)).toEqual([a, b]);
  });

  it('usa a prancha aberta; sem prancha aberta, a primeira; sem nenhuma, cria uma', () => {
    const s = store();
    const a = addSheetAction(s);
    const b = addSheetAction(s);
    useUi.setState({ view: 'sheet', sheetId: b });
    expect(pranchaDoDiagrama(s)).toBe(b);
    useUi.setState({ view: 'plan', sheetId: null });
    expect(pranchaDoDiagrama(s)).toBe(a);
    const vazio = store();
    const criada = pranchaDoDiagrama(vazio);
    expect(sheetOf(vazio.project, criada)).toBeDefined();
    expect(vazio.project.sheets).toHaveLength(1);
  });
});

describe('inserir diagrama na prancha', () => {
  it('grava a vista com a origem do quadro e a escala natural 1:50', () => {
    const s = store();
    const r = inserirDiagramaNaPrancha(s, 'qd');
    const sheet = sheetOf(s.project, r.sheetId)!;
    expect(sheet.viewports).toHaveLength(1);
    const v = sheet.viewports[0]!;
    expect(v.view).toEqual({ kind: 'unifilar', quadroId: 'qd' });
    expect(v.scale).toBe(50);
    expect(v.size).toEqual({ w: 160, h: 110 });
    expect(r.numero).toBe(sheet.number);
  });

  it('aceita o quadro virtual "Sem quadro" sem gravar id nenhum', () => {
    const s = store();
    inserirDiagramaNaPrancha(s, null);
    expect(sheetOf(s.project, pranchaDoDiagrama(s))?.viewports[0]?.view).toEqual({ kind: 'unifilar' });
  });

  it('um único desfazer remove a vista e mantém a prancha', () => {
    const s = store();
    const r = inserirDiagramaNaPrancha(s, 'qd');
    s.undo();
    expect(sheetOf(s.project, r.sheetId)!.viewports).toHaveLength(0);
    expect(s.project.sheets).toHaveLength(1);
  });

  it('quadro inexistente é recusado antes de gravar qualquer vista', () => {
    const s = store();
    const sheetId = addSheetAction(s);
    expect(() => inserirDiagramaNaPrancha(s, 'nao_existe', sheetId)).toThrow();
    expect(sheetOf(s.project, sheetId)!.viewports).toHaveLength(0);
  });

  it('não altera o quadro nem os circuitos', () => {
    const s = store();
    const antes = structuredClone(s.project.circuitosEletricos);
    inserirDiagramaNaPrancha(s, 'qd');
    expect(s.project.circuitosEletricos).toEqual(antes);
  });
});
