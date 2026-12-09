import { zonaUtmDeLongitude, type Hemisferio } from './coordenadasUtm.ts';
import type { Localizacao } from './localizacao.ts';

/**
 * Sistema de coordenadas projetado (CRS) da Localização do projeto. O datum é sempre o SIRGAS 2000, o mesmo que o
 * diálogo de Localização declara para as coordenadas UTM (`coordenadasUtm.ts`).
 */
export interface CrsLocalizacao {
  /** Código EPSG (ex.: 31983). */
  epsg: number;
  /** `EPSG:31983`: o nome que os programas BIM gravam no `IfcProjectedCRS`. */
  codigo: string;
  /** Nome do sistema (ex.: `SIRGAS 2000 / UTM zone 23S`). */
  nome: string;
  zona: number;
  hemisferio: Hemisferio;
}

/**
 * EPSG do SIRGAS 2000 / UTM: 31965 + (zona − 11) nas zonas 11N a 22N e 31977 + (zona − 17) nas zonas 17S a 25S
 * (conferidos no PROJ). Fora dessas faixas o SIRGAS 2000 não define o sistema e não há CRS a declarar.
 */
export function epsgSirgas2000Utm(zona: number, hemisferio: Hemisferio): number | null {
  if (!Number.isInteger(zona)) return null;
  if (hemisferio === 'N') return zona >= 11 && zona <= 22 ? 31965 + (zona - 11) : null;
  return zona >= 17 && zona <= 25 ? 31977 + (zona - 17) : null;
}

/**
 * CRS da Localização: zona e hemisfério gravados, ou deduzidos da latitude/longitude quando só elas existem.
 * `null` quando o projeto não tem localização suficiente ou o SIRGAS 2000 não cobre a zona: nesse caso o IFC sai sem CRS
 * (é o que fazem Revit e ArchiCAD sem coordenadas compartilhadas) em vez de declarar um sistema que o usuário não definiu.
 */
export function crsDaLocalizacao(l: Localizacao | undefined): CrsLocalizacao | null {
  if (!l) return null;
  let zona = l.utmZona;
  let hemisferio = l.hemisferio;
  if (zona === undefined || hemisferio === undefined) {
    if (typeof l.latitude !== 'number' || typeof l.longitude !== 'number') return null;
    zona = zonaUtmDeLongitude(l.longitude);
    hemisferio = l.latitude < 0 ? 'S' : 'N';
  }
  const epsg = epsgSirgas2000Utm(zona, hemisferio);
  if (epsg === null) return null;
  return { epsg, codigo: `EPSG:${epsg}`, nome: `SIRGAS 2000 / UTM zone ${zona}${hemisferio}`, zona, hemisferio };
}
