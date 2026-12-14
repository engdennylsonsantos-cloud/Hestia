/**
 * 0.2.9 — óptica de meio no modelo de materiais: aparência → `MaterialUnico` → `SceneMaterial`, carga defensiva e
 * forma canônica (chave de deduplicação).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_MATERIALS } from './defaults.ts';
import { materialDoCatalogoUnico } from './catalogoMateriaisUnico.ts';
import { normalizarMaterial } from './materialBlocks.ts';
import { canonico, chaveDeConteudo, deMaterialDeComponente, deMaterialDoProjeto, opticaDaAparencia, opticaParaContrato, paraSceneMaterial } from './materialUnico.ts';
import type { Material } from './types.ts';

const agua = (): Material => DEFAULT_MATERIALS.find((m) => m.id === 'mat_agua')!;

describe('óptica da aparência', () => {
  it('padrões do contrato: comprimento 0,35 m e fase 0; faixas são grampeadas', () => {
    expect(opticaDaAparencia({ ondas: { amplitudeM: 0.01 } })).toEqual({ ondas: { amplitudeM: 0.01, comprimentoM: 0.35, fase: 0 } });
    expect(opticaDaAparencia({ ondas: { amplitudeM: 1, comprimentoM: 99 } })?.ondas).toEqual({ amplitudeM: 0.05, comprimentoM: 5, fase: 0 });
    expect(opticaDaAparencia({ transmissao: 7 })).toEqual({ transmissao: 1 });
    expect(opticaDaAparencia({ absorcao: { cor: '#2a7f8f', distanciaM: 500 } })?.absorcao).toEqual({ cor: '#2a7f8f', distanciaM: 100 });
  });

  it('sem nada útil não há óptica (material comum não ganha campo)', () => {
    expect(opticaDaAparencia(undefined)).toBeUndefined();
    expect(opticaDaAparencia({})).toBeUndefined();
    expect(opticaDaAparencia({ transmissao: 0 })).toBeUndefined();
    expect(opticaDaAparencia({ absorcao: { cor: 'x', distanciaM: 2 } })).toBeUndefined();
    expect(opticaParaContrato({})).toBeUndefined();
  });
});

describe('contrato exportado', () => {
  it('mat_agua: IOR 1,33 e óptica de água; voil: transmissão 0,6; veludo e blackout sem óptica', () => {
    const a = paraSceneMaterial('mat_agua', deMaterialDoProjeto(agua()));
    expect(a.ior).toBe(1.33);
    expect(a.optics).toEqual({ absorption: { color: '#2a7f8f', distance: 2 }, ripple: { amplitude: 0.003, wavelength: 0.35, phase: 0 } });
    const voil = paraSceneMaterial('v', deMaterialDeComponente(materialDoCatalogoUnico('comp_tecido_voil')!));
    expect(voil.optics).toEqual({ diffuseTransmission: 0.6 });
    expect(paraSceneMaterial('v', deMaterialDeComponente(materialDoCatalogoUnico('comp_tecido_veludo')!)).optics).toBeUndefined();
    expect(paraSceneMaterial('b', deMaterialDeComponente(materialDoCatalogoUnico('comp_tecido_blackout')!)).optics).toBeUndefined();
  });

  it('a forma canônica muda com a fase da onda e não muda sem óptica', () => {
    const m = agua();
    const a = deMaterialDoProjeto(m);
    const b = deMaterialDoProjeto({ ...m, aparencia: { ...m.aparencia, ondas: { amplitudeM: 0.003, comprimentoM: 0.35, fase: 2 } } });
    expect(chaveDeConteudo(a)).not.toBe(chaveDeConteudo(b));
    expect(canonico(a)).toContain('"optica"');
    const tinta = deMaterialDoProjeto(DEFAULT_MATERIALS.find((x) => x.id === 'mat_tinta')!);
    expect(canonico(tinta)).not.toContain('optica');
  });
});

describe('carga defensiva (normalizarMaterial)', () => {
  const comAparencia = (aparencia: Record<string, unknown>): Material => ({ ...agua(), identidade: { origem: 'x' }, aparencia } as unknown as Material);

  it('mantém óptica válida e descarta lixo sem recusar o material', () => {
    const ok = normalizarMaterial(comAparencia({ transmissao: 0.6, absorcao: { cor: '#2a7f8f', distanciaM: 2 }, ondas: { amplitudeM: 0.003, fase: 1 } }));
    expect(ok.aparencia?.transmissao).toBe(0.6);
    expect(ok.aparencia?.absorcao).toEqual({ cor: '#2a7f8f', distanciaM: 2 });
    expect(ok.aparencia?.ondas).toEqual({ amplitudeM: 0.003, fase: 1 });
    const ruim = normalizarMaterial(comAparencia({ transmissao: 'muita', absorcao: { cor: 'azul', distanciaM: 2 }, ondas: { amplitudeM: 'alta' } }));
    expect(ruim.aparencia?.transmissao).toBeUndefined();
    expect(ruim.aparencia?.absorcao).toBeUndefined();
    expect(ruim.aparencia?.ondas).toBeUndefined();
  });
});
