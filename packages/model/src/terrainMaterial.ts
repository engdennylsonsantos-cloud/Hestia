import { materialDoCatalogoUnico } from './catalogoMateriaisUnico.ts';
import { tipoDoTerreno } from './terrainTipo.ts';
import type { Id, Material, Project, Terrain, TerrainRegion } from './types.ts';

/**
 * Material do terreno e das regiões de terreno: campo `materialId` do próprio terreno/região, com o tipo de terreno como
 * padrão de superfície quando o terreno não escolhe um material próprio. A biblioteca única (`catalogoMateriaisUnico.ts`)
 * é a fonte dos materiais de terreno (grama, terra, brita, cascalho) quando o projeto ainda não os tem.
 */

/** Material padrão de terreno natural (gramado) para projetos novos e para a exportação ao render de projetos antigos. */
export const MATERIAL_TERRENO_PADRAO: Id = 'mat_grama';

/** Ids dos materiais de terreno da biblioteca única (`mat_*`). */
export const MATERIAIS_TERRENO: readonly Id[] = ['mat_grama', 'mat_terra', 'mat_brita', 'mat_cascalho'];

/** O material existe no projeto ou na biblioteca única? */
export function materialDeTerrenoConhecido(p: Pick<Project, 'materials'>, id: Id | undefined): id is Id {
  return id !== undefined && (p.materials[id] !== undefined || materialDoCatalogoUnico(id) !== undefined);
}

/** Material da superfície do terreno: o próprio do terreno vence o do tipo; `null` se nenhum é conhecido. */
export function materialExplicitoDoTerreno(
  p: Pick<Project, 'materials' | 'settings'>,
  t: Pick<Terrain, 'materialId' | 'tipoId'>,
): Id | null {
  if (materialDeTerrenoConhecido(p, t.materialId)) return t.materialId;
  const tipo = tipoDoTerreno(p.settings, t as Terrain);
  if (materialDeTerrenoConhecido(p, tipo?.superficieMaterialId)) return tipo!.superficieMaterialId!;
  return null;
}

/** Material da região: o próprio da região, senão o do terreno pai; `null` se nenhum é conhecido. */
export function materialExplicitoDaRegiao(
  p: Pick<Project, 'materials' | 'settings' | 'elements'>,
  r: Pick<TerrainRegion, 'materialId' | 'terrenoId'>,
): Id | null {
  if (materialDeTerrenoConhecido(p, r.materialId)) return r.materialId;
  const dono = p.elements[r.terrenoId];
  return dono?.kind === 'terrain' ? materialExplicitoDoTerreno(p, dono) : null;
}

/**
 * Material do terreno na exportação ao render: o material escolhido (terreno ou tipo); sem material (projeto antigo),
 * recebe o padrão gramado para não sair branco. O 3D do projeto antigo continua na aparência de antes (cor/tipo).
 */
export function materialDoTerrenoNoRender(p: Project, t: Terrain): Id {
  return materialExplicitoDoTerreno(p, t) ?? MATERIAL_TERRENO_PADRAO;
}

/** Material da região na exportação ao render: o da região, senão o do terreno (com o padrão gramado). */
export function materialDaRegiaoNoRender(p: Project, r: TerrainRegion): Id {
  if (materialDeTerrenoConhecido(p, r.materialId)) return r.materialId;
  const dono = p.elements[r.terrenoId];
  return dono?.kind === 'terrain' ? materialDoTerrenoNoRender(p, dono) : MATERIAL_TERRENO_PADRAO;
}

/** Material completo para a cena: o do projeto quando existe, senão o do catálogo único (ou `undefined`). */
export function materialDoTerrenoParaCena(p: Pick<Project, 'materials'>, id: Id): Material | undefined {
  return p.materials[id] ?? materialDoCatalogoUnico(id) ?? undefined;
}
