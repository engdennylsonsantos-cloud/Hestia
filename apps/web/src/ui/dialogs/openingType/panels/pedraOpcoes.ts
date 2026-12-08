import type { Id, Material } from '@hestia/model';
import type { Lang } from '../../../../editor/i18n.ts';
import { combinarMateriaisComPacote } from '../../../../editor/garantirMateriaisPacote.ts';

export function combinerOrSame(materials: Record<string, Material>, lang: Lang): Record<string, Material> {
  return combinarMateriaisComPacote(materials, lang);
}

export function opcoesPedra(
  materials: Record<string, Material>,
  ids: readonly Id[],
  atual?: Id,
): Array<{ valor: string; rotulo: string }> {
  const vistos = new Set<string>();
  const out: Array<{ valor: string; rotulo: string }> = [];
  if (atual && !ids.includes(atual)) {
    vistos.add(atual);
    out.push({ valor: atual, rotulo: materials[atual]?.name ?? atual });
  }
  for (const id of ids) {
    if (vistos.has(id)) continue;
    vistos.add(id);
    const m = materials[id];
    if (m) out.push({ valor: id, rotulo: m.name });
  }
  return out;
}
