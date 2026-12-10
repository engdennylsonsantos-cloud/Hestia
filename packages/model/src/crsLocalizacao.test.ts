import { describe, expect, it } from 'vitest';
import { crsDaLocalizacao, epsgSirgas2000Utm } from './crsLocalizacao.ts';
import { LOCALIZACAO_ZERO } from './localizacao.ts';

const loc = (extra: object) => ({ ...LOCALIZACAO_ZERO, origemE: 333000, origemN: 7394000, ...extra });

describe('EPSG do SIRGAS 2000 / UTM (códigos conferidos na projeção de referência)', () => {
  it('sul: 17S a 25S → 31977 a 31985', () => {
    expect(epsgSirgas2000Utm(17, 'S')).toBe(31977);
    expect(epsgSirgas2000Utm(23, 'S')).toBe(31983);
    expect(epsgSirgas2000Utm(25, 'S')).toBe(31985);
  });
  it('norte: 11N a 22N → 31965 a 31976', () => {
    expect(epsgSirgas2000Utm(11, 'N')).toBe(31965);
    expect(epsgSirgas2000Utm(22, 'N')).toBe(31976);
  });
  it('fora da cobertura do SIRGAS 2000 não há EPSG', () => {
    expect(epsgSirgas2000Utm(16, 'S')).toBeNull();
    expect(epsgSirgas2000Utm(26, 'S')).toBeNull();
    expect(epsgSirgas2000Utm(23, 'N')).toBeNull();
    expect(epsgSirgas2000Utm(23.5, 'S')).toBeNull();
  });
});

describe('crsDaLocalizacao', () => {
  it('zona e hemisfério gravados → EPSG:31983 (São Paulo)', () => {
    expect(crsDaLocalizacao(loc({ utmZona: 23, hemisferio: 'S' }))).toEqual({
      epsg: 31983,
      codigo: 'EPSG:31983',
      nome: 'SIRGAS 2000 / UTM zone 23S',
      zona: 23,
      hemisferio: 'S',
    });
  });
  it('só latitude e longitude: zona e hemisfério saem do ponto', () => {
    expect(crsDaLocalizacao(loc({ latitude: -23.55, longitude: -46.63 }))?.codigo).toBe('EPSG:31983');
  });
  it('sem localização, sem zona ou fora da cobertura: nenhum CRS (o IFC sai sem ele)', () => {
    expect(crsDaLocalizacao(undefined)).toBeNull();
    expect(crsDaLocalizacao(LOCALIZACAO_ZERO)).toBeNull();
    expect(crsDaLocalizacao(loc({ utmZona: 33, hemisferio: 'N' }))).toBeNull();
  });
});
