import { conflitosDaEsquadria, isOpening, type Project, type TipoConflito, type ValidationIssue } from '@hestia/model';
import { t as tr, type Lang } from './i18nMessages.ts';

/**
 * Avisos de conflito em planta das esquadrias (`conflitosDaEsquadria`, do modelo). Nunca bloqueiam a inserção: a
 * esquadria continua no projeto e o painel de Avisos mostra o que precisa mudar. Uma linha por conflito, com o
 * elemento envolvido (parede, pilar ou outra esquadria) em `ids` para o "Ir para".
 */
const CHAVE: Record<TipoConflito, Parameters<typeof tr>[1]> = {
  'vao-fora-da-parede': 'egb_issue_opening_conflict_outside',
  'vao-invade-parede': 'egb_issue_opening_conflict_intrude',
  'giro-bate-parede': 'egb_issue_opening_conflict_swing_wall',
  'giro-bate-esquadria': 'egb_issue_opening_conflict_swing_opening',
  'correr-sem-espaco': 'egb_issue_opening_conflict_slide',
};

export function openingConflitoIssues(p: Project, lang: Lang = 'pt'): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  for (const o of Object.values(p.elements)) {
    if (!isOpening(o)) continue;
    for (const c of conflitosDaEsquadria(p, o.id)) {
      const elemento = c.elementoId ?? o.hostId;
      out.push({
        severity: 'warning',
        code: `conflito-${c.tipo}`,
        message: tr(lang, CHAVE[c.tipo], { id: o.id, elemento }),
        elementId: o.id,
        ...(c.elementoId ? { ids: [o.id, c.elementoId] } : {}),
      });
    }
  }
  return out;
}
