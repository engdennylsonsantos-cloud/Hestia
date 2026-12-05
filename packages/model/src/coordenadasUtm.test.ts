import { describe, expect, it } from 'vitest';
import { convergenciaMeridiana, geoParaUtm, meridianoCentral, utmParaGeo, zonaUtmDeLongitude } from './coordenadasUtm.ts';

/** Ponto de referência em Fortaleza: latitude -3,7172°, longitude -38,5434° (zona 24 S). */
const FORTALEZA = { latitude: -3.7172, longitude: -38.5434 };
const FORTALEZA_E = 550702.5070359219;
const FORTALEZA_N = 9589118.830781749;

describe('zona e meridiano central', () => {
  it('a zona sai da longitude, com as bordas em 1 e 60', () => {
    expect(zonaUtmDeLongitude(-38.5434)).toBe(24);
    expect(zonaUtmDeLongitude(-45)).toBe(23);
    expect(zonaUtmDeLongitude(0)).toBe(31);
    expect(zonaUtmDeLongitude(-180)).toBe(1);
    expect(zonaUtmDeLongitude(180)).toBe(60);
  });

  it('o meridiano central da zona 24 é -39°', () => {
    expect(meridianoCentral(24)).toBe(-39);
    expect(meridianoCentral(23)).toBe(-45);
    expect(meridianoCentral(1)).toBe(-177);
  });
});

describe('geoParaUtm', () => {
  it('Fortaleza cai na zona 24 S com leste e norte de referência', () => {
    const u = geoParaUtm(FORTALEZA);
    expect(u.zona).toBe(24);
    expect(u.hemisferio).toBe('S');
    expect(u.e).toBeCloseTo(FORTALEZA_E, 3);
    expect(u.n).toBeCloseTo(FORTALEZA_N, 3);
  });

  it('no meridiano central, o leste é 500 000 m', () => {
    const u = geoParaUtm({ latitude: 0, longitude: -39 });
    expect(u.zona).toBe(24);
    expect(u.hemisferio).toBe('N');
    expect(u.e).toBeCloseTo(500000, 6);
    expect(u.n).toBeCloseTo(0, 6);
  });

  it('no hemisfério sul o falso norte soma 10 000 000 m', () => {
    const u = geoParaUtm({ latitude: -0.0001, longitude: -39 });
    expect(u.hemisferio).toBe('S');
    expect(u.e).toBeCloseTo(500000, 6);
    expect(u.n).toBeGreaterThan(9000000);
    expect(u.n).toBeLessThan(10000000);
  });

  it('Nova York cai na zona 18 N com valores de referência', () => {
    const u = geoParaUtm({ latitude: 40.7128, longitude: -74.006 });
    expect(u.zona).toBe(18);
    expect(u.hemisferio).toBe('N');
    expect(u.e).toBeCloseTo(583959.372324113, 3);
    expect(u.n).toBeCloseTo(4507350.998397536, 3);
  });
});

describe('utmParaGeo', () => {
  it('volta o ponto de referência de Fortaleza', () => {
    const g = utmParaGeo({ e: FORTALEZA_E, n: FORTALEZA_N, zona: 24, hemisferio: 'S' });
    expect(g.latitude).toBeCloseTo(FORTALEZA.latitude, 9);
    expect(g.longitude).toBeCloseTo(FORTALEZA.longitude, 9);
  });

  it('500 000 m / 0 m na zona 24 N devolve o meridiano central no equador', () => {
    const g = utmParaGeo({ e: 500000, n: 0, zona: 24, hemisferio: 'N' });
    expect(g.latitude).toBeCloseTo(0, 9);
    expect(g.longitude).toBeCloseTo(-39, 9);
  });

  it('10 000 000 m com hemisfério S devolve o equador', () => {
    const g = utmParaGeo({ e: 500000, n: 10000000, zona: 24, hemisferio: 'S' });
    expect(g.latitude).toBeCloseTo(0, 9);
    expect(g.longitude).toBeCloseTo(-39, 9);
  });
});

describe('ida e volta', () => {
  it('erro menor que 0,01 m e 1e-7° em pontos dos dois hemisférios', () => {
    const pontos = [
      FORTALEZA,
      { latitude: -23.55, longitude: -46.6333 },
      { latitude: -15.7939, longitude: -47.8828 },
      { latitude: 40.7128, longitude: -74.006 },
      { latitude: -33.8688, longitude: 151.2093 },
    ];
    for (const ponto of pontos) {
      const utm = geoParaUtm(ponto);
      const geo = utmParaGeo(utm);
      expect(Math.abs(geo.latitude - ponto.latitude)).toBeLessThan(1e-7);
      expect(Math.abs(geo.longitude - ponto.longitude)).toBeLessThan(1e-7);

      const deVolta = geoParaUtm(geo);
      expect(Math.abs(deVolta.e - utm.e)).toBeLessThan(0.01);
      expect(Math.abs(deVolta.n - utm.n)).toBeLessThan(0.01);
      expect(deVolta.zona).toBe(utm.zona);
      expect(deVolta.hemisferio).toBe(utm.hemisferio);
    }
  });
});

describe('convergência meridiana', () => {
  it('é zero no meridiano central da zona', () => {
    expect(convergenciaMeridiana(-3.7172, -39, 24)).toBeCloseTo(0, 12);
    expect(convergenciaMeridiana(40.7128, -75, 18)).toBeCloseTo(0, 12);
  });

  it('no ponto de Fortaleza vale cerca de -0,0296° (a leste do meridiano central, no hemisfério sul)', () => {
    expect(convergenciaMeridiana(-3.7172, -38.5434, 24)).toBeCloseTo(-0.029602858733, 9);
  });
});
