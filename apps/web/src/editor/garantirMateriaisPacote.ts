import { materiaisExtras, type Id, type Material, type ProjectStore } from '@hestia/model';
import type { Lang } from './i18n.ts';

/** Mapa por id dos materiais do pacote PBR embutido no idioma pedido. */
export function catalogoExtrasMapa(lang: Lang = 'pt'): Record<Id, Material> {
  const out: Record<Id, Material> = {};
  for (const m of materiaisExtras(lang)) out[m.id] = m;
  return out;
}

/**
 * Junta `materiais` do projeto com materiais embutidos do pacote ainda ausentes (projetos antigos),
 * mantendo sempre prioridade total aos materiais já salvos no projeto.
 */
export function combinarMateriaisComPacote(
  materiais: Readonly<Record<Id, Material>>,
  lang: Lang = 'pt',
): Record<Id, Material> {
  return { ...catalogoExtrasMapa(lang), ...materiais };
}

/**
 * Garante no store que todos os materiais de pacote referenciados em `ids` existam em `project.materials`
 * (idempotente: não toca em materiais já cadastrados nem cria comandos quando nada falta).
 */
export function garantirMateriaisDoPacoteNoStore(
  store: ProjectStore,
  ids: Iterable<Id | undefined>,
  lang: Lang = 'pt',
): void {
  const extras = catalogoExtrasMapa(lang);
  const vistos = new Set<Id>();
  for (const id of ids) {
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    if (store.project.materials[id]) continue;
    const mat = extras[id];
    if (mat) store.exec({ type: 'upsertMaterial', material: mat });
  }
}
