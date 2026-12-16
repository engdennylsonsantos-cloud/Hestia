import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_OPENING_TYPES, type OpeningType } from '@hestia/model';
import { TypeThumb } from './TypePreview.tsx';
import { previewElevationDrawList } from './dialogs/openingType/previewViews.ts';

/**
 * Miniatura do seletor de tipos (Hestia 0.2.9): a porta e a janela deixam o desenho esquemático de cor fixa e passam a
 * ser a elevação colorida do modelo único. Os testes observam o SVG gerado (a mesma fonte da miniatura e da prévia).
 */
const tipo = (id: string): OpeningType => DEFAULT_OPENING_TYPES.find((t) => t.id === id)!;
const html = (t: OpeningType): string =>
  renderToStaticMarkup(createElement(TypeThumb, { subject: { kind: t.kind, type: t } }));
const contagem = (svg: string): number => (svg.match(/data-op="fill"/g) ?? []).length;

describe('miniatura colorida do tipo', () => {
  it('porta de alumínio usa a cor do alumínio, não a cor de madeira', () => {
    const aluminio = html(tipo('ot_pcamarao4_280x220'));
    const madeira = html(tipo('ot_pgiro90'));
    expect(aluminio).toContain('#b8bdc2');
    expect(aluminio).not.toContain('#a9794a');
    expect(madeira).toContain('#a9794a');
  });

  it('a folha usa o próprio material, mesmo com o batente de outro', () => {
    const base = tipo('ot_pgiro90');
    const folhaAluminio = html({ ...base, frameMaterialId: 'mat_madeira', leafMaterialId: 'mat_aluminio' });
    expect(folhaAluminio).toContain('#a9794a');
    expect(folhaAluminio).toContain('#b8bdc2');
  });

  it('vidro fumê muda a cor do vidro na miniatura', () => {
    const base = tipo('ot_j120');
    const claro = html(base);
    const fumê = html({ ...base, glassKind: 'smoke' });
    expect(fumê).not.toBe(claro);
    expect(fumê).toContain('#5f6368');
    expect(claro).not.toContain('#5f6368');
  });

  it('camarão, guilhotina e veneziana desenham a geometria do plano, não o esquema genérico', () => {
    const camarao = tipo('ot_pcamarao2_160');
    const camaraoComum = html({ ...camarao, plan: 'swing' });
    expect(html(camarao)).not.toBe(camaraoComum);

    const guilhotina = tipo('ot_jg_100x150');
    const guilhotinaComum = html({ ...guilhotina, plan: 'casement' });
    expect(html(guilhotina)).not.toBe(guilhotinaComum);

    const veneziana = tipo('ot_jven_120x100');
    const venezianaLisa = { ...veneziana, plan: 'fixed' as const, leafStyle: 'glass' as const };
    expect(html(veneziana)).not.toBe(html(venezianaLisa));
    // As lamelas da veneziana são peças próprias: mais preenchimentos que o vidro liso do mesmo vão.
    expect(contagem(html(veneziana))).toBeGreaterThan(contagem(html(venezianaLisa)));
  });

  it('o plano também muda a lista do desenho, além do SVG', () => {
    const camarao = previewElevationDrawList(tipo('ot_pcamarao2_160'), { visual: 'shaded' }).drawList;
    const comum = previewElevationDrawList({ ...tipo('ot_pcamarao2_160'), plan: 'swing' }, { visual: 'shaded' }).drawList;
    expect(camarao.fills.length).not.toBe(comum.fills.length);
  });
});
