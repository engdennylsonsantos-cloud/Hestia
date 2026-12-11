import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildTemplate, templates } from '@hestia/model';
import { useI18n } from '../../editor/i18n.ts';
import { StartDialog } from './OtherDialogs.tsx';

/* Auditoria P2-13: o modelo "casa-disciplinas" aparece na tela de Novo projeto (e o modelo continua construindo). */

beforeEach(() => {
  useI18n.setState({ lang: 'pt' });
});

describe('Novo projeto: modelo de disciplinas (P2-13)', () => {
  it('o cartão do modelo aparece com nome, descrição e a marca de modelo', () => {
    const modelo = templates('pt').find((m) => m.id === 'casa-disciplinas')!;
    const html = renderToStaticMarkup(createElement(StartDialog));
    expect(html).toContain(modelo.name);
    expect(html).toContain(modelo.description);
    expect(html).toContain('modelo');
  });

  it('o modelo casa-disciplinas continua construindo um projeto com as plantas de disciplina', () => {
    const p = buildTemplate('casa-disciplinas', 'pt');
    expect(p.planViews?.length ?? 0).toBeGreaterThan(0);
    expect(p.disciplines?.some((d) => d.id === 'preventivo')).toBe(true);
  });
});
