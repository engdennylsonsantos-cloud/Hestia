import { afterEach, describe, expect, it } from 'vitest';
import { buildTemplate, type SectionView } from '@hestia/model';
import { useUi } from './state.ts';
import { visibilityOf } from './viewVisibility.ts';

const corte = (patch: Partial<SectionView> = {}): SectionView => ({
  id: 'sec_disc',
  name: 'Corte Disciplina',
  kind: 'section',
  a: { x: 0, y: 0 },
  b: { x: 4, y: 0 },
  depth: 5,
  ...patch,
});

afterEach(() => useUi.setState({ view: 'plan', planKind: 'floor', levelId: 'lv_0', areaPlanId: null, sectionId: null, minhaDisciplina: null }));

describe('disciplina do corte/elevação', () => {
  it('destaca a disciplina da vista e esmaece as outras', () => {
    const p = structuredClone(buildTemplate('casa-disciplinas'));
    p.views = [corte({ discipline: 'estrutura' })];
    useUi.setState({ view: 'section', sectionId: 'sec_disc', minhaDisciplina: null });

    const vis = visibilityOf(p, useUi.getState());
    expect(vis.toneCategories.wall).toBe('halftone');
    expect(vis.toneCategories.column).toBe('normal');
    expect(vis.toneCategories.plumbingFixture).toBe('hidden');
    expect(vis.hidden.has('cd_c_vaso')).toBe(true);
  });

  it('vale para disciplina criada no gerenciador, sem lista fixa no código', () => {
    const p = structuredClone(buildTemplate('casa-disciplinas'));
    p.disciplines = [{ id: 'gas', name: 'Gás' }];
    p.views = [corte({ discipline: 'gas' })];
    useUi.setState({ view: 'section', sectionId: 'sec_disc', minhaDisciplina: null });

    const vis = visibilityOf(p, useUi.getState());
    expect(vis.toneCategories.wall).toBe('halftone');
    expect(vis.toneCategories.plumbingFixture).toBe('halftone');
  });

  it('sem disciplina na vista, continua o predefinido (Arquitetura)', () => {
    const p = structuredClone(buildTemplate('casa-disciplinas'));
    p.views = [corte()];
    useUi.setState({ view: 'section', sectionId: 'sec_disc', minhaDisciplina: null });

    const vis = visibilityOf(p, useUi.getState());
    expect(vis.toneCategories.wall).toBe('normal');
    expect(vis.toneCategories.column).toBe('normal');
  });
});
