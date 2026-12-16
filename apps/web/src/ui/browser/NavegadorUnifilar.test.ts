import { ProjectStore, createEmptyProject, emptyTitleBlock, type Component, type Project, type Sheet } from '@hestia/model';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { editor } from '../../editor/controller.ts';
import { useI18n } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { VistasPorTipo } from './Views.tsx';
import { fonteEmPrancha, vistasDoProjeto } from './navModos.ts';

/*
 * Diagrama unifilar no navegador de projeto: um nó por quadro, arrastável para a prancha, no grupo próprio; e o filtro
 * "Só vistas fora de prancha" reconhece a vista já colocada na folha.
 */

const comp = (id: string, familyId: string): Component => ({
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
});

function projeto(): Project {
  return {
    ...createEmptyProject('t'),
    elements: {
      qd: comp('qd', 'fam_quadro_distribuicao_eletrico'),
      qd2: comp('qd2', 'fam_quadro_distribuicao_eletrico'),
    },
    circuitosEletricos: {
      cir_1: { id: 'cir_1', nome: 'C1', tipo: 'iluminacao', quadroId: 'qd', tensao: 127, cor: '#d9480f', pontos: [] },
    },
    quadrosEletricos: { qd: { id: 'qd', nome: 'QD 1A' }, qd2: { id: 'qd2', nome: 'QD 2' } },
  };
}

function html(busca = '', ativaId: string | null = null): string {
  return renderToStaticMarkup(createElement(VistasPorTipo, { busca, soForaDePrancha: false, ativaId }));
}

beforeEach(() => {
  useI18n.setState({ lang: 'pt' });
  useUi.setState({ view: 'plan', sheetId: null, levelId: 'lv_0' });
  editor.load(new ProjectStore(projeto()).project, 'unifilar.hestia.json');
});

describe('navegador: diagrama unifilar', () => {
  it('mostra um grupo próprio com um nó por quadro e o menu do nó', () => {
    const marca = html('', 'unif:qd');
    expect(marca).toContain('data-node="g:unifilar"');
    expect(marca).toContain('Diagramas unifilares (2)');
    expect(marca).toContain('data-node="unif:qd"');
    expect(marca).toContain('data-node="unif:qd2"');
    expect(marca).toContain('QD 1A');
    expect(marca).toContain('QD 2');
    expect(marca).toContain('Diagrama unifilar');
  });

  it('o filtro "Só vistas fora de prancha" reconhece o diagrama já inserido', () => {
    const p = editor.project;
    const sheet: Sheet = {
      id: 'sht_1',
      number: 'A-101',
      name: 'Elétrico',
      size: 'A3',
      orientation: 'landscape',
      margin: 10,
      titleBlock: emptyTitleBlock(),
      viewports: [{ id: 'vpt_1', view: { kind: 'unifilar', quadroId: 'qd' }, at: { x: 10, y: 10 }, size: { w: 160, h: 110 }, scale: 50 }],
    };
    const comPrancha = { ...p, sheets: [sheet] };
    editor.load(comPrancha, 'unifilar.hestia.json');
    const item = vistasDoProjeto(comPrancha).find((i) => i.id === 'unif:qd');
    expect(item?.emPrancha).toBe(true);
    expect(fonteEmPrancha([{ kind: 'unifilar', quadroId: 'qd' }], { kind: 'unifilar', quadroId: 'qd' })).toBe(true);
    expect(fonteEmPrancha([{ kind: 'unifilar', quadroId: 'qd' }], { kind: 'unifilar', quadroId: 'qd2' })).toBe(false);
    expect(fonteEmPrancha([{ kind: 'unifilar' }], { kind: 'unifilar', quadroId: null })).toBe(true);
  });
});
