import type { AvisoPreventivo } from '@hestia/engine';
import { isRoom, type Id, type Project } from '@hestia/model';
import { type Lang, type useT } from '../../editor/i18n.ts';

/*
 * Texto de cada aviso do preventivo no idioma da interface. O motor só devolve códigos e números (sem texto); as chaves ficam em
 * `editor/i18n/areas/mep029-incendio.ts` (prefixo da ficha: m94_, m95_...). Código desconhecido aparece como o próprio código.
 */

type Tradutor = ReturnType<typeof useT>['t'];

// units-ok: o motor entrega mm e % fixos (NOTAS-PROJETO §6); o texto já traz a unidade, sem conversão do projeto
const numero = (v: number | undefined, lang: Lang): string => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(v ?? 0);

/** Nomes dos ambientes por id, para listar "Cozinha, Quarto" no aviso. */
export function nomesDeAmbientes(p: Project, ids: readonly Id[] | undefined): string {
  return (ids ?? []).map((id) => { const e = p.elements[id]; return isRoom(e) ? e.name : id; }).join(', ');
}

export function textoDoAvisoPreventivo(a: AvisoPreventivo, t: Tradutor, lang: Lang, p: Project): string {
  switch (a.codigo) {
    case 'area_sem_cobertura':
      return t('m94_area_sem_cobertura', { pct: numero(a.valor, lang), metros: numero((a.limite ?? 0) / 1000, lang), ambientes: nomesDeAmbientes(p, a.ambientes) });
    case 'alca_acima_do_limite':
      return t('m94_alca', { mm: numero(a.valor, lang), limite: numero(a.limite, lang) });
    case 'base_abaixo_do_minimo':
      return t('m94_base', { mm: numero(a.valor, lang), limite: numero(a.limite, lang) });
    case 'extintor_sem_placa':
      return t('m94_sem_placa', { mm: numero(a.limite, lang) });
    default:
      return a.codigo;
  }
}
