import { isLot, levelElevation, type Lot } from '@hestia/model';
import { gid, type IfcCtx } from './ifcCtx.ts';
import { localPlacement } from './ifcSolids.ts';
import { list, num, OMIT, ref, stepString } from './ifcStep.ts';

/**
 * Lote no IFC4: um `IFCANNOTATION` por lote, com o contorno como `IFCPOLYLINE` fechada (`Annotation`/`GeometricCurveSet`, subcontexto
 * `Annotation` PLAN_VIEW), contido no `IFCSITE`. O `IfcSite` em si não pode ter representação (SPS008), por isso o limite do terreno
 * vai numa anotação. Recuos e limites urbanísticos ficam só no Hestia (`Hestia_*`). Sem lote, nada é escrito.
 */
const porOrdemEId = (a: Lot, b: Lot): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function addLotes(c: IfcCtx, site: { id: number; place: number }, context: number): void {
  const lotes = Object.values(c.p.elements).filter(isLot).filter((l) => l.contorno.length >= 3).sort(porOrdemEId);
  if (lotes.length === 0) return;
  const w = c.w;
  const sub = w.add('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', ["'Annotation'", "'Plan'", '*', '*', '*', '*', ref(context), OMIT, '.PLAN_VIEW.', OMIT]);
  const escritos: number[] = [];
  for (const l of lotes) {
    const z = levelElevation(c.p, l.levelId);
    const pontos = l.contorno.map((q) => w.add('IFCCARTESIANPOINT', [list([num(q.x), num(q.y), num(z)])]));
    // Fecha com a MESMA referência do primeiro ponto (GEM111).
    const curva = w.add('IFCPOLYLINE', [list([...pontos, pontos[0]!].map(ref))]);
    const conjunto = w.add('IFCGEOMETRICCURVESET', [list([ref(curva)])]);
    const rep = w.add('IFCSHAPEREPRESENTATION', [ref(sub), "'Annotation'", "'GeometricCurveSet'", list([ref(conjunto)])]);
    const shape = w.add('IFCPRODUCTDEFINITIONSHAPE', [OMIT, OMIT, list([ref(rep)])]);
    const place = localPlacement(w, site.place, [0, 0, 0]);
    const produto = w.add('IFCANNOTATION', [gid(`lote:${l.id}`), OMIT, stepString(l.name || l.id), OMIT, stepString('Lote'), ref(place), ref(shape)]);
    c.products?.set(l.id, produto);
    escritos.push(produto);
  }
  w.add('IFCRELCONTAINEDINSPATIALSTRUCTURE', [gid('contain:site:lote'), OMIT, OMIT, OMIT, list(escritos.map(ref)), ref(site.id)]);
}
