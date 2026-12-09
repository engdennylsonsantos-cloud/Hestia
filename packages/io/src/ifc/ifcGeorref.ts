/**
 * Georreferência do IFC, como o Revit: um único ângulo de norte (`Localizacao.norteVerdadeiro`, o "Angle to True North"),
 * a origem em coordenadas compartilhadas (leste, norte, altitude) e o sistema de coordenadas (EPSG).
 *
 * - `IfcGeometricRepresentationContext.TrueNorth`: o norte verdadeiro no plano XY do projeto, (sen θ, cos θ).
 * - `IfcProjectedCRS` + `IfcMapConversion`: só quando a Localização define o CRS (`crsDaLocalizacao`). O eixo X do projeto
 *   no mapa é (cos θg, sen θg), com θg = θ + γ (`anguloQuadricula`: γ = convergência meridiana, quando há zona e latitude/longitude):
 *   é exatamente `coordenadaReal` do modelo, então a coordenada de mapa de um ponto no IFC é a mesma que o Hestia mostra, e
 *   confere com a projeção (PROJ). `TrueNorth` continua sendo o norte verdadeiro θ, sem correção.
 * - Sem CRS não se escreve nada além do `TrueNorth`: nada é inventado (o aviso GRF003 da buildingSMART permanece).
 */
import { anguloQuadricula, crsDaLocalizacao, localizacaoDe, type Project } from '@hestia/model';
import { t, type Lang } from '../i18n.ts';
import { num, OMIT, ref, type StepWriter, stepString } from './ifcStep.ts';

/** Norte verdadeiro no plano do projeto: o ângulo θ vai do +y do projeto até o norte, sentido horário. */
export function trueNorthOf(p: Pick<Project, 'localizacao'>): [number, number] {
  const theta = localizacaoDe(p).norteVerdadeiro;
  return theta === 0 ? [0, 1] : [Math.sin(theta), Math.cos(theta)];
}

/** `IfcProjectedCRS` e `IfcMapConversion` da Localização (SIRGAS 2000 / UTM). Devolve `false` quando não há CRS a declarar. */
export function addGeorreferencia(w: StepWriter, p: Project, context: number, lengthUnit: number): boolean {
  const crs = crsDaLocalizacao(p.localizacao);
  if (!crs || !p.localizacao) return false;
  const l = p.localizacao;
  const angulo = anguloQuadricula(l); // θ + γ: o eixo X no mapa segue a quadrícula do CRS (a coordenadaReal do modelo)
  const projected = w.add('IFCPROJECTEDCRS', [
    stepString(crs.codigo),
    stepString(crs.nome),
    stepString('SIRGAS2000'),
    OMIT,
    stepString('UTM'),
    stepString(`${crs.zona}${crs.hemisferio}`),
    ref(lengthUnit),
  ]);
  w.add('IFCMAPCONVERSION', [
    ref(context),
    ref(projected),
    num(l.origemE),
    num(l.origemN),
    num(l.cotaZero),
    num(Math.cos(angulo)),
    num(Math.sin(angulo)),
    OMIT,
  ]);
  return true;
}

/** Aviso de exportação quando o IFC sai sem sistema de coordenadas (sem zona UTM na Localização); `null` se há CRS a declarar. */
export function avisoSemGeorreferencia(p: Pick<Project, 'localizacao'>, lang: Lang): string | null {
  return crsDaLocalizacao(p.localizacao) ? null : t(lang, 'io_ifc_no_georef');
}
