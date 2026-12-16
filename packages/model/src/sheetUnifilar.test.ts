import { describe, expect, it } from 'vitest';
import { createEmptyProject, type Component } from './index.ts';
import { applySheetCommand, dropOrphanViewports, viewSourceIssue } from './sheetCommands.ts';

/*
 * Fonte de vista "unifilar" na prancha: sem `quadroId` é o quadro virtual "Sem quadro" e vale sempre; com `quadroId`, o
 * componente do quadro precisa existir. Não é campo novo do esquema: a vista só cita o id já existente no projeto.
 */

const quadro = (id: string): Component => ({
  id,
  kind: 'component',
  familyId: 'fam_quadro_distribuicao_eletrico',
  typeId: null,
  levelId: 'lv_0',
  order: 0,
  x: 0,
  y: 0,
  z: 0,
  rotation: 0,
  mirrored: false,
  mark: id,
});

describe('vista de diagrama unifilar na prancha', () => {
  it('quadro existente e quadro virtual "Sem quadro" são aceitos', () => {
    const p = createEmptyProject('t');
    p.elements = { qd: quadro('qd') };
    expect(viewSourceIssue(p, { kind: 'unifilar', quadroId: 'qd' })).toBeNull();
    expect(viewSourceIssue(p, { kind: 'unifilar' })).toBeNull();
  });

  it('quadro apagado é recusado com a mensagem do idioma', () => {
    const p = createEmptyProject('t');
    p.elements = { qd: quadro('qd') };
    expect(viewSourceIssue(p, { kind: 'unifilar', quadroId: 'sumiu' })).toBe('Quadro do diagrama inexistente');
    expect(viewSourceIssue(p, { kind: 'unifilar', quadroId: 'sumiu' }, 'en')).toBe('Diagram panel does not exist');
  });

  it('a vista órfã sai da prancha no mesmo comando que apaga o quadro', () => {
    const p = createEmptyProject('t');
    p.elements = { qd: quadro('qd') };
    p.sheets = [{
      id: 'sht_1',
      number: 'A-101',
      name: 'Elétrico',
      size: 'A3',
      orientation: 'landscape',
      margin: 10,
      titleBlock: { project: '', client: '', author: '', date: '', revision: '' },
      viewports: [{ id: 'vpt_1', view: { kind: 'unifilar', quadroId: 'qd' }, at: { x: 10, y: 10 }, size: { w: 160, h: 110 }, scale: 50 }],
    }];
    delete p.elements.qd;
    dropOrphanViewports(p);
    expect(p.sheets[0]!.viewports).toEqual([]);
  });

  it('o comando de prancha recusa a vista com quadro inexistente antes de gravar', () => {
    const p = createEmptyProject('t');
    p.elements = { qd: quadro('qd') };
    p.sheets = [{
      id: 'sht_1',
      number: 'A-101',
      name: 'Elétrico',
      size: 'A3',
      orientation: 'landscape',
      margin: 10,
      titleBlock: { project: '', client: '', author: '', date: '', revision: '' },
      viewports: [],
    }];
    expect(() => applySheetCommand(p, {
      type: 'addViewport',
      sheetId: 'sht_1',
      viewport: { id: 'vpt_1', view: { kind: 'unifilar', quadroId: 'sumiu' }, at: { x: 10, y: 10 }, size: { w: 160, h: 110 }, scale: 50 },
    })).toThrow('Quadro do diagrama inexistente');
    expect(p.sheets[0]!.viewports).toEqual([]);
  });
});
