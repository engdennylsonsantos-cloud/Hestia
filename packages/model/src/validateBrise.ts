import { dist } from '@hestia/geom';
import type { TipoBrise } from './briseTypes.ts';
import { briseModulos, brisePecas, tipoBriseOf, tiposBriseOf } from './brise.ts';
import { LIMITES_BRISE } from './briseTypes.ts';
import { t, type Lang } from './i18n.ts';
import { isBrise, type Brise, type Project } from './types.ts';
import type { ValidationIssue } from './validate.ts';

/** Problema de um tipo de brise (usado pelo comando e pela validação do tipo). */
export function tipoBriseIssue(tipo: TipoBrise, lang: Lang = 'pt'): string | null {
  if (typeof tipo.id !== 'string' || tipo.id.trim() === '') return t(lang, 'md_brise_id');
  if (tipo.direcaoRipas !== 'vertical' && tipo.direcaoRipas !== 'horizontal') return t(lang, 'md_brise_direction');
  const sec = tipo.secaoRipas;
  if (!sec || !(Number.isFinite(sec.largura) && sec.largura > 0) || !(Number.isFinite(sec.espessura) && sec.espessura > 0)) return t(lang, 'md_brise_section');
  if (!(Number.isFinite(tipo.espacamento) && tipo.espacamento >= 0)) return t(lang, 'md_brise_spacing');
  if (!(Number.isFinite(tipo.afastamento) && tipo.afastamento >= 0)) return t(lang, 'md_brise_offset');
  if (!(Number.isFinite(tipo.altura) && tipo.altura > 0)) return t(lang, 'md_brise_height');
  if (typeof tipo.materialRipasId !== 'string' || tipo.materialRipasId === '') return t(lang, 'md_brise_material');
  if (typeof tipo.materialEstruturaId !== 'string' || tipo.materialEstruturaId === '') return t(lang, 'md_brise_material');
  if (tipo.estrutura) {
    const e = tipo.estrutura;
    if (!(Number.isFinite(e.secaoLargura) && e.secaoLargura > 0) || !(Number.isFinite(e.secaoEspessura) && e.secaoEspessura > 0) || !(Number.isFinite(e.espacamentoMaximo) && e.espacamentoMaximo > 0)) {
      return t(lang, 'md_brise_structure');
    }
    if (typeof e.materialId !== 'string' || e.materialId === '') return t(lang, 'md_brise_material');
  }
  if (tipo.modulos) {
    const m = tipo.modulos;
    if (!['fixo', 'correr', 'camarao'].includes(m.tipo)) return t(lang, 'md_brise_modules');
    if (!(Number.isFinite(m.larguraModulo) && m.larguraModulo > 0)) return t(lang, 'md_brise_modules');
  }
  return null;
}

function briseIssue(p: Project, b: Brise, lang: Lang): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const name = b.mark || b.id;
  const push = (code: string, key: Parameters<typeof t>[1], params: Record<string, string | number> = {}): void =>
    void out.push({ severity: 'error', code, message: t(lang, key, { name, ...params }), elementId: b.id });
  const tipos = tiposBriseOf(p, lang);
  const tipo = tipos[b.typeId];
  if (!tipo) push('brise-type-missing', 'md_brise_type_missing');
  if (!p.levels.some((l) => l.id === b.levelId)) push('brise-level-missing', 'md_brise_level_missing');
  const comprimento = dist(b.a, b.b);
  if (!(comprimento >= LIMITES_BRISE.comprimentoMin)) push('brise-zero-length', 'md_brise_zero_length');
  if (tipo) {
    const issue = tipoBriseIssue(tipo, lang);
    if (issue) push('brise-type-invalid', 'md_brise_type_invalid', { detail: issue });
    if (b.altura !== null && b.altura !== undefined && !(Number.isFinite(b.altura) && b.altura > 0)) push('brise-height', 'md_brise_height');
    if (b.afastamento !== null && b.afastamento !== undefined && !(Number.isFinite(b.afastamento) && b.afastamento >= 0)) push('brise-offset', 'md_brise_offset');
    if (Number.isFinite(comprimento) && comprimento > 0) {
      const pecas = brisePecas(p, b, lang);
      const n = pecas.filter((q) => q.tipo === 'ripa').length;
      const montantes = pecas.filter((q) => q.tipo === 'montante').length;
      if (n > LIMITES_BRISE.ripas) push('brise-limit', 'md_brise_limit', { what: t(lang, 'md_brise_what_slats'), max: LIMITES_BRISE.ripas });
      if (montantes > LIMITES_BRISE.montantes) push('brise-limit', 'md_brise_limit', { what: t(lang, 'md_brise_what_supports'), max: LIMITES_BRISE.montantes });
      if (briseModulos(p, b, lang).length > LIMITES_BRISE.modulos) push('brise-limit', 'md_brise_limit', { what: t(lang, 'md_brise_what_modules'), max: LIMITES_BRISE.modulos });
    }
  }
  return out;
}

/** Problemas de modelo de todos os brises do projeto. */
export function briseIssues(p: Project, lang: Lang = 'pt'): ValidationIssue[] {
  return Object.values(p.elements)
    .filter(isBrise)
    .flatMap((b) => briseIssue(p, b, lang));
}

export { tipoBriseOf };
