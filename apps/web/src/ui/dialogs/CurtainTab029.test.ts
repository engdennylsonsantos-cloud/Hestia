import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createEmptyProject, type CurtainSpec } from '@hestia/model';
import { AbaCortina } from './CurtainTab.tsx';
import { t } from '../../editor/i18n.ts';

const grade: CurtainSpec = {
  depth: 0.1,
  u: { mode: 'fixedNumber', count: 4 },
  v: { mode: 'fixedNumber', count: 2 },
  mullions: {
    interiorVertical: 'mul_ret_50x100',
    interiorHorizontal: 'mul_ret_50x100',
    borderStart: 'mul_ret_50x100',
    borderEnd: 'mul_ret_50x100',
    borderBottom: 'mul_ret_50x100',
    borderTop: 'mul_ret_50x100',
    corner: null,
    joinPriority: 'vertical',
  },
  defaultPanelTypeId: 'pnl_vidro_10',
};

describe('aba Cortina (ficha d10-cortina): perfis por classe, vidro estrutural, módulo regular e travessa principal', () => {
  it('mostra os controles de perfil por classe e o vidro estrutural, só com o kit', () => {
    const html = renderToStaticMarkup(createElement(AbaCortina, { curtain: grade, project: createEmptyProject(), onChange: () => undefined }));
    expect(html).toContain('id="ct-vidro-estrutural"');
    expect(html).toContain(t('pt', 'pct_structural_glazing'));
    for (const classe of ['mullionBorder', 'mullionInterior', 'transomBorder', 'transomInterior']) {
      expect(html).toContain(`id="ct-perfil-${classe}-larg"`);
      expect(html).toContain(`id="ct-perfil-${classe}-mat"`);
    }
    expect(html).toContain(t('pt', 'pct_profile_mullion_border'));
    expect(html).toContain(t('pt', 'pct_profile_transom_interior'));
    expect(html).not.toMatch(/<select(?![^>]*kit-lista)[^>]*>/);
    expect(html).not.toMatch(/type="number"/);
  });

  it('mostra o módulo regular e a travessa principal alinhada a um nível', () => {
    const p = createEmptyProject();
    const html = renderToStaticMarkup(createElement(AbaCortina, { curtain: { ...grade, regularModule: 1.3 }, project: p, onChange: () => undefined }));
    expect(html).toContain('id="ct-modulo-alvo"');
    expect(html).toContain('id="ct-modulo-aplicar"');
    expect(html).toContain(t('pt', 'pct_regular_module_apply'));
    expect(html).toContain('id="ct-travessa-nivel"');
    expect(html).toContain(t('pt', 'pct_main_transom_level'));
    expect(html).toContain(t('pt', 'pct_main_transom_none'));
  });

  it('textos novos existem nos sete idiomas', () => {
    const chaves = ['pct_profiles', 'pct_profile_mullion_border', 'pct_structural_glazing', 'pct_regular_module', 'pct_main_transom'] as const;
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'] as const) {
      for (const chave of chaves) {
        const texto = t(lang, chave);
        expect(texto, `${lang}:${chave}`).not.toBe(chave);
        expect(texto.length, `${lang}:${chave}`).toBeGreaterThan(2);
      }
    }
  });
});
