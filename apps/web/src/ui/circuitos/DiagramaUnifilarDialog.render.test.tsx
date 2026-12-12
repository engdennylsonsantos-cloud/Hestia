import { ProjectStore, createEmptyProject, type CircuitoEletrico, type Component, type Project } from '@hestia/model';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { editor } from '../../editor/controller.ts';
import { useI18n } from '../../editor/i18n.ts';
import { useUi } from '../../editor/state.ts';
import { DiagramaUnifilarDialog } from './DiagramaUnifilarDialog.tsx';

/*
 * Diálogo do diagrama unifilar: a prévia usa a mesma função da prancha e o botão do kit insere a vista. O texto do
 * circuito aparece já na prévia (antes de qualquer inserção).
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
  const circuitos: Record<string, CircuitoEletrico> = {
    cir_1: { id: 'cir_1', nome: 'C1', tipo: 'iluminacao', quadroId: 'qd', tensao: 127, cor: '#1c7ed6', pontos: [{ componenteId: 'lum1', potenciaVA: 40 }] },
  };
  return {
    ...createEmptyProject('t'),
    elements: { qd: comp('qd', 'fam_quadro_distribuicao_eletrico'), lum1: comp('lum1', 'fam_luminaria_plafon_redondo') },
    circuitosEletricos: circuitos,
    quadrosEletricos: { qd: { id: 'qd', nome: 'QD 1A' } },
  };
}

beforeEach(() => {
  useI18n.setState({ lang: 'pt' });
  editor.load(new ProjectStore(projeto()).project, 'unifilar.hestia.json');
  useUi.setState({ dialog: 'diagramaUnifilar', dialogArg: 'qd' });
});

describe('diálogo do diagrama unifilar', () => {
  it('mostra a prévia do quadro e o botão de inserir do kit', () => {
    const html = renderToStaticMarkup(createElement(DiagramaUnifilarDialog, { quadroIdInicial: 'qd' }));
    expect(html).toContain('Diagrama unifilar');
    expect(html).toContain('QD 1A');
    expect(html).toContain('C1 — Iluminação — 40 VA');
    expect(html).toContain('Inserir na prancha');
    expect(html).toContain('Sugestão de cálculo básico');
  });
});
