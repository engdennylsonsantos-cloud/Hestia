import { describe, expect, it } from 'vitest';
import { coordenadaReal, createEmptyProject, type Localizacao, type Project } from '@hestia/model';
import { exportIfc } from './ifcExport.ts';
import type { IfcGeometry } from './ifcTypes.ts';

const VAZIA: IfcGeometry = { walls: [], openings: [], floors: [], slabs: [], roofs: [], stairs: [] };
const ifcDe = (p: Project): string => exportIfc(p, VAZIA, { timestamp: '2026-01-01T00:00:00' });
const projeto = (localizacao?: Localizacao): Project => ({ ...createEmptyProject('Georref'), ...(localizacao ? { localizacao } : {}) });
const linha = (texto: string, tipo: string): string | undefined => new RegExp(`^#\\d+=${tipo}\\(.*\\);$`, 'm').exec(texto)?.[0];
/** TrueNorth do contexto: a direção que o `IFCGEOMETRICREPRESENTATIONCONTEXT` referencia no último atributo. */
function trueNorth(texto: string): [number, number] {
  const ctx = linha(texto, 'IFCGEOMETRICREPRESENTATIONCONTEXT')!;
  const id = /#(\d+)\);$/.exec(ctx)![1];
  const dir = new RegExp(`^#${id}=IFCDIRECTION\\(\\(([^,]+),([^)]+)\\)\\);$`, 'm').exec(texto)!;
  return [Number(dir[1]), Number(dir[2])];
}

const SP: Localizacao = { origemE: 333000, origemN: 7394000, cotaZero: 760, norteVerdadeiro: (30 * Math.PI) / 180, utmZona: 23, hemisferio: 'S' };

describe('georreferência do IFC (como o Revit: um ângulo, coordenadas compartilhadas, EPSG)', () => {
  it('sem localização: nada de CRS e o TrueNorth é (0, 1)', () => {
    const t = ifcDe(projeto());
    expect(t).not.toContain('IFCPROJECTEDCRS');
    expect(t).not.toContain('IFCMAPCONVERSION');
    expect(trueNorth(t)).toEqual([0, 1]);
  });

  it('localização sem zona (só origem e norte): sem CRS, mas o TrueNorth acompanha o ângulo', () => {
    const t = ifcDe(projeto({ origemE: 10, origemN: 20, cotaZero: 0, norteVerdadeiro: Math.PI / 2 }));
    expect(t).not.toContain('IFCPROJECTEDCRS');
    expect(t).not.toContain('IFCMAPCONVERSION');
    const [x, y] = trueNorth(t);
    expect(x).toBeCloseTo(1, 6);
    expect(y).toBeCloseTo(0, 6);
  });

  it('com zona e hemisfério: IfcProjectedCRS (EPSG:31983) e IfcMapConversion ligados ao contexto Model', () => {
    const t = ifcDe(projeto(SP));
    expect(linha(t, 'IFCPROJECTEDCRS')).toContain("'EPSG:31983','SIRGAS 2000 / UTM zone 23S','SIRGAS2000',$,'UTM','23S'");
    const conv = linha(t, 'IFCMAPCONVERSION')!;
    const ctxId = /^#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/m.exec(t)![1];
    const crsId = /^#(\d+)=IFCPROJECTEDCRS\(/m.exec(t)![1];
    expect(conv).toContain(`IFCMAPCONVERSION(#${ctxId},#${crsId},333000.000000,7394000.000000,760.000000,`);
    expect(conv.endsWith(',$);')).toBe(true);
  });

  it('a conversão de mapa é a coordenadaReal do modelo: eixo X do projeto em (cos θ, sen θ)', () => {
    const p = projeto(SP);
    const conv = linha(ifcDe(p), 'IFCMAPCONVERSION')!;
    const [e, n, , abscissa, ordenada] = /^#\d+=IFCMAPCONVERSION\(#\d+,#\d+,(.*),\$\);$/.exec(conv)![1]!.split(',').map(Number);
    expect([e, n]).toEqual([333000, 7394000]);
    // Ponto (10, 4) do projeto → mapa pela conversão do IFC: deve coincidir com o que o Hestia mostra (1 mm de tolerância: 6 casas).
    const x = 10;
    const y = 4;
    const real = coordenadaReal(p, { x, y });
    expect(e! + x * abscissa! - y * ordenada!).toBeCloseTo(real.leste, 3);
    expect(n! + x * ordenada! + y * abscissa!).toBeCloseTo(real.norte, 3);
  });

  it('TrueNorth do contexto: norte a 30° é (sen 30°, cos 30°)', () => {
    const [x, y] = trueNorth(ifcDe(projeto(SP)));
    expect(x).toBeCloseTo(0.5, 6);
    expect(y).toBeCloseTo(Math.sqrt(3) / 2, 6);
  });

  it('com latitude/longitude, a conversão de mapa usa θ + γ e o TrueNorth continua θ (SP: γ ≈ +0,6514°)', () => {
    const geo: Localizacao = { ...SP, latitude: -23.55, longitude: -46.63 };
    const t = ifcDe(projeto(geo));
    const [, , , abscissa, ordenada] = /^#\d+=IFCMAPCONVERSION\(#\d+,#\d+,(.*),\$\);$/m.exec(t)![1]!.split(',').map(Number);
    const gama = (0.6514 * Math.PI) / 180;
    const thetaG = geo.norteVerdadeiro + gama;
    expect(abscissa).toBeCloseTo(Math.cos(thetaG), 4);
    expect(ordenada).toBeCloseTo(Math.sin(thetaG), 4);
    const [x, y] = trueNorth(t);
    expect(x).toBeCloseTo(0.5, 6);
    expect(y).toBeCloseTo(Math.sqrt(3) / 2, 6);
    const p = projeto(geo);
    const [e, n] = [333000, 7394000];
    const real = coordenadaReal(p, { x: 10, y: 4 });
    expect(e + 10 * abscissa! - 4 * ordenada!).toBeCloseTo(real.leste, 3);
    expect(n + 10 * ordenada! + 4 * abscissa!).toBeCloseTo(real.norte, 3);
  });
});

describe('aviso de exportação sem georreferência', () => {
  it('avisa sem Localização com zona e fica calado com CRS', async () => {
    const { avisoSemGeorreferencia } = await import('./ifcGeorref.ts');
    expect(avisoSemGeorreferencia(projeto(), 'pt')).toContain('Localização');
    expect(avisoSemGeorreferencia(projeto(), 'en')).toContain('Location');
    expect(avisoSemGeorreferencia(projeto(SP), 'pt')).toBeNull();
  });
});
