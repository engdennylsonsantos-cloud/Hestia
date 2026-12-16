import { ProjectStore, createEmptyProject, type CircuitoEletrico, type Component, type Project } from '@hestia/model';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { editor } from '../../editor/controller.ts';
import { useI18n } from '../../editor/i18n.ts';
import { QuadroDeCargasDialog } from '../dialogs/QuadroDeCargasDialog.tsx';

/*
 * O quadro de cargas tem o menu "Diagrama unifilar" no rodapé, além das ações de CSV e das tabelas de cálculo. O
 * diálogo abre com o primeiro quadro do projeto selecionado.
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
});

describe('quadro de cargas: menu do diagrama unifilar', () => {
  it('oferece o diagrama unifilar junto das ações do quadro', () => {
    const html = renderToStaticMarkup(createElement(QuadroDeCargasDialog));
    expect(html).toContain('Diagrama unifilar');
    expect(html).toContain('QD 1A');
    expect(html).toContain('C1');
  });
});
