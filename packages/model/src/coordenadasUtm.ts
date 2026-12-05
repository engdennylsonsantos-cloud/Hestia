/**
 * Conversão entre coordenadas geográficas (graus decimais) e UTM (metros), pela transversa de Mercator
 * (Krüger/Snyder, k0 = 0,9996, falso leste 500 000 m, falso norte 10 000 000 m no hemisfério sul).
 *
 * O datum é o SIRGAS 2000 (= GRS80). Para o cálculo usamos os parâmetros do WGS84: a diferença entre os
 * dois elipsoides é desprezível nas distâncias de um projeto de arquitetura (submilimétrica na prática).
 * As funções são puras e não dependem do projeto; a zona sai da longitude (1..60).
 */

/** Hemisfério do ponto: `N` (norte) ou `S` (sul). */
export type Hemisferio = 'N' | 'S';

/** Coordenada UTM: leste e norte em metros, zona 1..60 e hemisfério. */
export interface CoordenadaUtm {
  e: number;
  n: number;
  zona: number;
  hemisferio: Hemisferio;
}

/** Coordenada geográfica em graus decimais (latitude negativa ao sul, longitude negativa a oeste). */
export interface CoordenadaGeo {
  latitude: number;
  longitude: number;
}

/** Elipsoide WGS84/GRS80 (a diferença é desprezível para o projeto). */
const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);
const K0 = 0.9996;
const FALSO_LESTE = 500000;
const FALSO_NORTE_SUL = 10000000;
const GRAU = Math.PI / 180;

const emGraus = (rad: number): number => rad / GRAU;
const emRadianos = (graus: number): number => graus * GRAU;

/** Zona UTM (1..60) que contém a longitude, com a borda de 180° na zona 60. */
export function zonaUtmDeLongitude(longitude: number): number {
  const zona = Math.floor((longitude + 180) / 6) + 1;
  return Math.min(60, Math.max(1, zona));
}

/** Meridiano central da zona, em graus. */
export function meridianoCentral(zona: number): number {
  return (zona - 1) * 6 - 180 + 3;
}

/** Latitude e longitude (graus) → UTM, com a zona e o hemisfério deduzidos do próprio ponto. */
export function geoParaUtm({ latitude, longitude }: CoordenadaGeo): CoordenadaUtm {
  const zona = zonaUtmDeLongitude(longitude);
  const hemisferio: Hemisferio = latitude < 0 ? 'S' : 'N';
  const lat = emRadianos(latitude);
  const lon = emRadianos(longitude);
  const lon0 = emRadianos(meridianoCentral(zona));

  const senLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const tanLat = Math.tan(lat);
  const n = A / Math.sqrt(1 - E2 * senLat * senLat);
  const t = tanLat * tanLat;
  const c = EP2 * cosLat * cosLat;
  const a = cosLat * (lon - lon0);

  const m =
    A *
    ((1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 * E2 * E2) / 256) * lat -
      ((3 * E2) / 8 + (3 * E2 * E2) / 32 + (45 * E2 * E2 * E2) / 1024) * Math.sin(2 * lat) +
      ((15 * E2 * E2) / 256 + (45 * E2 * E2 * E2) / 1024) * Math.sin(4 * lat) -
      ((35 * E2 * E2 * E2) / 3072) * Math.sin(6 * lat));

  const e =
    FALSO_LESTE +
    K0 *
      n *
      (a +
        ((1 - t + c) * a * a * a) / 6 +
        ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * a * a * a * a * a) / 120);

  const norte =
    K0 *
    (m +
      n *
        tanLat *
        ((a * a) / 2 +
          ((5 - t + 9 * c + 4 * c * c) * a * a * a * a) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * a * a * a * a * a * a) / 720));

  return {
    e,
    n: hemisferio === 'S' ? norte + FALSO_NORTE_SUL : norte,
    zona,
    hemisferio,
  };
}

/** UTM → latitude e longitude (graus), usando a zona e o hemisfério informados. */
export function utmParaGeo({ e, n, zona, hemisferio }: CoordenadaUtm): CoordenadaGeo {
  const x = e - FALSO_LESTE;
  const y = hemisferio === 'S' ? n - FALSO_NORTE_SUL : n;
  const m = y / K0;

  const mu = m / (A * (1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 * E2 * E2) / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 * e1 * e1) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 * e1 * e1 * e1) / 32) * Math.sin(4 * mu) +
    ((151 * e1 * e1 * e1) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 * e1 * e1 * e1) / 512) * Math.sin(8 * mu);

  const sen1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const c1 = EP2 * cos1 * cos1;
  const t1 = tan1 * tan1;
  const n1 = A / Math.sqrt(1 - E2 * sen1 * sen1);
  const r1 = (A * (1 - E2)) / Math.pow(1 - E2 * sen1 * sen1, 1.5);
  const d = x / (n1 * K0);

  const latitude =
    phi1 -
    ((n1 * tan1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d * d * d * d) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d * d * d * d * d * d) / 720);

  const longitude =
    emRadianos(meridianoCentral(zona)) +
    (d -
      ((1 + 2 * t1 + c1) * d * d * d) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d * d * d * d * d) / 120) /
      cos1;

  return { latitude: emGraus(latitude), longitude: emGraus(longitude) };
}

/**
 * Convergência meridiana (graus) entre o norte da quadrícula e o norte verdadeiro no ponto, para a zona dada.
 * É zero no meridiano central e cresce para as bordas. Positiva a leste do meridiano central no hemisfério norte.
 */
export function convergenciaMeridiana(latitude: number, longitude: number, zona: number): number {
  const delta = emRadianos(longitude - meridianoCentral(zona));
  return emGraus(Math.atan(Math.tan(delta) * Math.sin(emRadianos(latitude))));
}
