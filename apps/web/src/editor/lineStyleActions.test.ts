import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, detailLineStyleId, lineStylesOf, type DetailLine } from '@hestia/model';
import { t, useI18n, type Lang } from './i18n.ts';
import { deleteLineStyle, nextLineStyleId, saveLineStyle } from './lineStyleActions.ts';

const LANGS: Lang[] = ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'];
const KEYS = [
  'ls_dlg_title', 'ls_dlg_sub', 'ls_style', 'ls_new', 'ls_duplicate', 'ls_delete', 'ls_name', 'ls_weight', 'ls_weight_mm', 'ls_color',
  'ls_color_auto', 'ls_pattern', 'ls_pat_solid', 'ls_pat_dashed', 'ls_pat_dash_dot', 'ls_pat_dotted', 'ls_pat_hidden', 'ls_show_length',
  'ls_len_inherit', 'ls_len_yes', 'ls_len_no', 'ls_usage', 'ls_reassign', 'ls_delete_reassign', 'ls_copy_suffix', 'ls_new_name',
  'ls_field_style', 'ls_manage', 'ls_sec_line', 'ls_sec_text', 'ls_text_inherit', 'ls_font_inherit', 'ls_inherit', 'ls_offset', 'ls_a11y_preview', 'ls_color_custom', 'ls_undo_edit', 'ls_undo_delete', 'ls_a11y_color',
] as const;

const linha = (id: string, extra: Partial<DetailLine> = {}): DetailLine => ({ id, a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, ...extra });

describe('estilos de linha: textos em todos os idiomas', () => {
  it('cada chave existe, não está vazia e mantém os marcadores {n}, {mm} e {value}', () => {
    for (const lang of LANGS) {
      for (const k of KEYS) {
        const txt = t(lang, k);
        expect(txt, `${lang}.${k}`).toBeTruthy();
        expect(txt, `${lang}.${k}`).not.toBe(k);
      }
      expect(t(lang, 'ls_usage', { n: '3' })).toContain('3');
      expect(t(lang, 'ls_weight_mm', { mm: '0.25' })).toContain('0.25');
      expect(t(lang, 'ls_len_inherit', { value: 'X' })).toContain('X');
      expect(t(lang, 'ls_text_inherit', { value: '2,5' })).toContain('2,5');
      expect(t(lang, 'ls_a11y_preview', { name: 'Eixo' })).toContain('Eixo');
    }
  });

  it('os idiomas diferem entre si (nada ficou em português nos outros)', () => {
    for (const k of ['ls_dlg_title', 'ls_pat_dash_dot', 'ls_delete_reassign'] as const) {
      const pt = t('pt', k);
      for (const lang of LANGS.filter((l) => l !== 'pt')) expect(t(lang, k), `${lang}.${k}`).not.toBe(pt);
    }
  });
});

describe('estilos de linha: ações do app', () => {
  it('salvar semeia os embutidos no idioma da interface, num único passo de desfazer', () => {
    useI18n.setState({ lang: 'en' });
    const s = new ProjectStore(createEmptyProject());
    const id = nextLineStyleId(s);
    expect(saveLineStyle(s, { id, name: 'Walls', weight: 5, color: '#123456', pattern: 'dash-dot' }).ok).toBe(true);
    expect(lineStylesOf(s.project).map((x) => x.name).slice(0, 4)).toEqual(['Thin', 'Medium', 'Wide', 'Hidden']);
    expect(lineStylesOf(s.project).at(-1)!.name).toBe('Walls');
    expect(nextLineStyleId(s)).toBe('ls_u2');
    s.undo();
    expect(s.project.lineStyles).toBeUndefined();
    useI18n.setState({ lang: 'pt' });
  });

  it('erro do modelo volta como mensagem, sem alterar o projeto', () => {
    const s = new ProjectStore(createEmptyProject());
    const r = saveLineStyle(s, { id: 'ls_u1', name: ' ', weight: 1, color: 'auto', pattern: 'solid' });
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
    expect(s.project.lineStyles).toBeUndefined();
  });

  it('excluir em uso sem destino falha; com destino reatribui e desfaz tudo de uma vez', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addDetailLine', levelId: 'lv_0', item: linha('a', { styleId: 'ls_eixo' }) });
    expect(deleteLineStyle(s, 'ls_eixo').ok).toBe(false);
    expect(deleteLineStyle(s, 'ls_eixo', 'ls_grossa').ok).toBe(true);
    expect(detailLineStyleId(s.project.levels.find((l) => l.id === 'lv_0')!.detailLines![0]!)).toBe('ls_grossa');
    expect(lineStylesOf(s.project).some((x) => x.id === 'ls_eixo')).toBe(false);
    s.undo();
    expect(s.project.lineStyles).toBeUndefined();
    expect(detailLineStyleId(s.project.levels.find((l) => l.id === 'lv_0')!.detailLines![0]!)).toBe('ls_eixo');
  });
});
