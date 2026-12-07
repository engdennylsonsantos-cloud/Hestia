/**
 * Conversão geodésica → UTM para a localização do projeto (frente a6-site).
 *
 * O projeto guarda coordenadas planas em metros (`Localizacao.origemE/origemN`); latitude e longitude são convertidas
 * por esta projeção WGS84/SIRGAS 2000, sem dependência externa. Fórmulas de Snyder (USGS PP 1395), série de 6ª ordem.
 */

export interface Utm {
  /** Leste (m), já com o falso leste de 500 km. */
  readonly easting: number;
  /** Norte (m), já com o falso norte de 10.000 km no hemisfério sul. */
  readonly northing: number;
  /** Fuso UTM (1 a 60). */
  readonly zone: number;
  readonly hemisferio: 'N' | 'S';
}

const A = 6378137;
const F = 1 / 298.257223563;
const K0 = 0.9996;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);

const GRAU = Math.PI / 180;

/** Fuso UTM com as exceções da Noruega e de Svalbard. */
export function fusoUtm(latitude: number, longitude: number): number {
  let zone = Math.floor((longitude + 180) / 6) + 1;
  if (latitude >= 56 && latitude < 64 && longitude >= 3 && longitude < 12) zone = 32;
  if (latitude >= 72 && latitude < 84) {
    if (longitude >= 0 && longitude < 9) zone = 31;
    else if (longitude >= 9 && longitude < 21) zone = 33;
    else if (longitude >= 21 && longitude < 33) zone = 35;
    else if (longitude >= 33 && longitude < 42) zone = 37;
  }
  return zone;
}

/**
 * Latitude/longitude em graus → UTM. O chamador valida a faixa (−90..90, −180..180); aqui só a projeção.
 * Ponto exatamente no equador fica no hemisfério norte (norte 0, sem o falso norte).
 */
export function utmDe(latitude: number, longitude: number): Utm {
  const lat = latitude * GRAU;
  const lon = longitude * GRAU;
  const zone = fusoUtm(latitude, longitude);
  const lon0 = ((zone - 1) * 6 - 180 + 3) * GRAU;

  const seno = Math.sin(lat);
  const cosseno = Math.cos(lat);
  const tangente = Math.tan(lat);
  const n = A / Math.sqrt(1 - E2 * seno * seno);
  const t = tangente * tangente;
  const c = EP2 * cosseno * cosseno;
  const a = (lon - lon0) * cosseno;

  const m =
    A *
    ((1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * lat -
      ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * lat) +
      ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * lat) -
      ((35 * E2 ** 3) / 3072) * Math.sin(6 * lat));

  const x = K0 * n * (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * a ** 5) / 120);
  const y =
    K0 *
    (m +
      n *
        tangente *
        (a ** 2 / 2 +
          ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * a ** 6) / 720));

  const hemisferio = latitude < 0 ? 'S' : 'N';
  return {
    easting: x + 500_000,
    northing: hemisferio === 'S' ? y + 10_000_000 : y,
    zone,
    hemisferio,
  };
}

/** Texto do sistema de referência no formato que o projeto usa nos exemplos (`SIRGAS 2000 / UTM 23S`). */
export function sistemaUtm(u: Utm): string {
  return `SIRGAS 2000 / UTM ${u.zone}${u.hemisferio}`;
}
