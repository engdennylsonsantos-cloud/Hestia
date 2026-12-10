import { assetParts, furnitureDefArrays, furniturePartWorldTransform, isFurniture, mat4Det3, type Furniture, type FurnitureAsset } from '@hestia/model';
import { gid, langOf, storeyOf, type IfcCtx } from './ifcCtx.ts';
import { faceSetOf, tessellatedShape } from './ifcGeneric.ts';
import { localPlacement } from './ifcSolids.ts';
import { OMIT, ref, stepString } from './ifcStep.ts';
import { t } from '../i18n.ts';

/**
 * Móvel importado (`Furniture`, asset de malha) vira `IFCFURNITURE` no pavimento do nível, com o corpo em `IFCTRIANGULATEDFACESET`:
 * as peças do bloco já no mundo (posição, giro, escala e espelho da instância), cota local do pavimento. Peça espelhada
 * (determinante negativo) tem a ordem dos vértices invertida para as normais não virarem. `ObjectType` = nome do arquivo de origem.
 * Asset ausente ou sem malha: o móvel não sai e o exportador avisa, sem falhar.
 */
const porOrdemEId = (a: Furniture, b: Furniture): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function malhaDoMovel(f: Furniture, asset: FurnitureAsset, elev: number): { positions: number[]; indices: number[] } {
  const positions: number[] = [];
  const indices: number[] = [];
  const defs = new Map(asset.defs.map((d) => [d.id, d] as const));
  for (const part of assetParts(asset)) {
    const def = defs.get(part.defId);
    if (!def) continue;
    const m = furniturePartWorldTransform(f, part, asset, elev);
    const arr = furnitureDefArrays(def);
    const base = positions.length / 3;
    for (let i = 0; i + 2 < arr.positions.length; i += 3) {
      const x = arr.positions[i]!, y = arr.positions[i + 1]!, z = arr.positions[i + 2]!;
      positions.push(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!);
    }
    const inverte = mat4Det3(m) < 0;
    for (let i = 0; i + 2 < arr.indices.length; i += 3) {
      const a = arr.indices[i]!, b = arr.indices[i + 1]!, c = arr.indices[i + 2]!;
      indices.push(base + a, base + (inverte ? c : b), base + (inverte ? b : c));
    }
  }
  return { positions, indices };
}

export function addMoveis(c: IfcCtx): void {
  for (const f of Object.values(c.p.elements).filter(isFurniture).sort(porOrdemEId)) {
    const st = storeyOf(c, f.levelId);
    if (!st) continue;
    const asset = c.p.furniture?.assets[f.assetId];
    const faceSet = asset ? faceSetOf(c.w, malhaDoMovel(f, asset, st.elev), st.elev) : null;
    if (faceSet === null) {
      c.avisos?.push(t(langOf(c), 'io_ifc_furniture_without_mesh', { name: f.name || f.id }));
      continue;
    }
    const place = localPlacement(c.w, st.place, [0, 0, 0]);
    const shape = tessellatedShape(c.w, c.ctx, faceSet);
    const produto = c.w.add('IFCFURNITURE', [gid(`movel:${f.id}`), OMIT, stepString(f.name || f.id), OMIT, stepString(asset!.sourceFileName), ref(place), ref(shape), OMIT, OMIT]);
    c.products?.set(f.id, produto);
    st.contained.push(produto);
  }
}
