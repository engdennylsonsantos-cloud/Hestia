import { applyTransform, type Transform } from '@hestia/geom';
import type { Command } from './commands.ts';
import type { Brise, TipoBrise } from './briseTypes.ts';
import { tiposBriseOf } from './brise.ts';
import { tipoBriseIssue } from './validateBrise.ts';
import { prunePlanElementTags } from './areaPlanCommands.ts';
import { t, type Lang } from './i18n.ts';
import { isBrise, type Id, type Project } from './types.ts';

/** Comando de brise, sem o `switch` de `commands.ts` (aquele arquivo passa do limite de linhas). */
export type BriseCommand = Extract<
  Command,
  { type: 'addBrise' | 'updateBrise' | 'deleteBrise' | 'upsertTipoBrise' | 'deleteTipoBrise' }
>;

function garantirMapa(p: Project, lang: Lang): Record<Id, TipoBrise> {
  p.tiposBrise = { ...tiposBriseOf(p, lang) };
  return p.tiposBrise;
}

/**
 * Aplica um comando de brise. Devolve false quando o comando não é de brise: quem chama segue o `switch` normal de
 * `applyCommand`. Cada comando valida antes de gravar e vira um passo de desfazer no histórico.
 */
export function applyBriseCommand(p: Project, c: Command, lang: Lang = 'pt'): boolean {
  switch (c.type) {
    case 'addBrise': {
      const tipos = garantirMapa(p, lang);
      if (!tipos[c.brise.typeId]) throw new Error(t(lang, 'md_cmd_brise_type_missing'));
      p.elements[c.brise.id] = { ...c.brise, kind: 'brise', order: p.nextOrder++ };
      return true;
    }
    case 'updateBrise': {
      const e = p.elements[c.id];
      if (!isBrise(e)) throw new Error(t(lang, 'md_cmd_brise_missing'));
      if (c.patch.typeId && !tiposBriseOf(p, lang)[c.patch.typeId]) throw new Error(t(lang, 'md_cmd_brise_type_missing'));
      p.elements[c.id] = { ...e, ...c.patch };
      return true;
    }
    case 'deleteBrise': {
      if (!isBrise(p.elements[c.id])) throw new Error(t(lang, 'md_cmd_brise_missing'));
      delete p.elements[c.id];
      for (const level of p.levels) if (level.tags?.length) level.tags = level.tags.filter((tag) => tag.hostId !== c.id);
      prunePlanElementTags(p);
      return true;
    }
    case 'upsertTipoBrise': {
      const issue = tipoBriseIssue(c.tipo, lang);
      if (issue) throw new Error(issue);
      const tipos = garantirMapa(p, lang);
      tipos[c.tipo.id] = { ...c.tipo };
      return true;
    }
    case 'deleteTipoBrise': {
      const tipos = tiposBriseOf(p, lang);
      if (!tipos[c.id]) throw new Error(t(lang, 'md_cmd_brise_type_missing'));
      if (Object.values(p.elements).some((e) => isBrise(e) && e.typeId === c.id)) throw new Error(t(lang, 'md_cmd_type_in_use'));
      if (Object.keys(tipos).length <= 1) throw new Error(t(lang, 'md_cmd_brise_last_type'));
      const resto = { ...tipos };
      delete resto[c.id];
      p.tiposBrise = resto;
      return true;
    }
    default:
      return false;
  }
}

/**
 * Transforma o brise (mover, girar, espelhar e copiar pelo comando genérico `transform`). No espelho o traçado é
 * invertido (a↔b): o afastamento é sempre positivo à esquerda de a→b, e inverter a direção mantém o painel do lado
 * refletido da fachada. O layout centrado de ripas, montantes e módulos é simétrico ao longo do comprimento.
 */
export function transformBrise(b: Brise, t: Transform): Brise {
  if (t.kind === 'mirror') return { ...b, a: applyTransform(t, b.b), b: applyTransform(t, b.a) };
  return { ...b, a: applyTransform(t, b.a), b: applyTransform(t, b.b) };
}
