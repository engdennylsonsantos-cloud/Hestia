import { brisePecasMundo, briseQuantities, isBrise, tiposBriseOf, type Brise, type Project } from '@hestia/model';
import { gid, langOf, materialOf, storeyOf, type IfcCtx } from './ifcCtx.ts';
import { addPropertySet, type PropValue } from './ifcProperties.ts';
import { bodyShape, extrudeSolid, localPlacement } from './ifcSolids.ts';
import { list, OMIT, en, ref, stepString } from './ifcStep.ts';
import { t } from '../i18n.ts';

/**
 * Brise / painel de ripas no IFC4: um `IFCSHADINGDEVICE` por instância, contido no pavimento do nível, com as ripas e os
 * montantes extrudados no referencial do traçado. Material das ripas associado ao produto; materiais e quantidades em
 * `Hestia_Brise`. O GlobalId estável é `brise:<id>`.
 */
function addBrise(c: IfcCtx, el: Brise): boolean {
  const st = storeyOf(c, el.levelId);
  if (!st) return false;
  const pecas = brisePecasMundo(c.p, el);
  if (pecas.length === 0) return false;
  const solids: number[] = [];
  for (const p of pecas) {
    const depth = p.z1 - p.z0;
    if (!(depth > 1e-6)) continue;
    solids.push(extrudeSolid(c.w, [p.poligono], p.z0 - st.elev, depth));
  }
  if (solids.length === 0) return false;
  const shape = bodyShape(c.w, c.ctx, 'SweptSolid', solids);
  const place = localPlacement(c.w, st.place, [0, 0, 0]);
  const q = briseQuantities(c.p, el, langOf(c));
  const name = el.mark || tiposBriseOf(c.p, langOf(c))[el.typeId]?.name || 'Brise';
  const product = c.w.add('IFCSHADINGDEVICE', [
    gid(`brise:${el.id}`),
    OMIT,
    stepString(name),
    el.comments ? stepString(el.comments) : OMIT,
    stepString('BRISE'),
    ref(place),
    ref(shape),
    OMIT,
    en('USERDEFINED'),
  ]);
  c.products?.set(el.id, product);
  st.contained.push(product);
  c.w.add('IFCRELASSOCIATESMATERIAL', [gid(`mat:brise:${el.id}`), OMIT, OMIT, OMIT, list([ref(product)]), ref(materialOf(c, q.materialRipasId))]);
  if (q.materialEstruturaId !== q.materialRipasId) {
    c.w.add('IFCRELASSOCIATESMATERIAL', [gid(`mat:brise:estrutura:${el.id}`), OMIT, OMIT, OMIT, list([ref(product)]), ref(materialOf(c, q.materialEstruturaId))]);
  } else {
    materialOf(c, q.materialEstruturaId);
  }
  const props: Array<readonly [string, PropValue]> = [
    ['Tipo', el.typeId],
    ['Comprimento', q.comprimento],
    ['Altura', q.altura],
    ['AreaPainel', q.areaPainel],
    ['Ripas', q.ripas],
    ['Montantes', q.montantes],
    ['Modulos', q.modulos],
    ['FolhasMoveis', q.folhasMoveis],
    ['MaterialRipas', c.p.materials[q.materialRipasId]?.name ?? q.materialRipasId],
    ['MaterialEstrutura', c.p.materials[q.materialEstruturaId]?.name ?? q.materialEstruturaId],
  ];
  addPropertySet(c, `pset:brise:${el.id}`, 'Hestia_Brise', props, product);
  return true;
}


export function addBrises(c: IfcCtx): void {
  const ids = Object.values(c.p.elements)
    .filter(isBrise)
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((x) => x.id);
  for (const id of ids) {
    const el = c.p.elements[id];
    if (!isBrise(el)) continue;
    if (!addBrise(c, el)) {
      c.avisos?.push(t(langOf(c), 'io_ifc_brise_without_level', { name: el.mark || id }));
    }
  }
}

export function _briseProjectCount(p: Pick<Project, 'elements'>): number {
  return Object.values(p.elements).filter(isBrise).length;
}
