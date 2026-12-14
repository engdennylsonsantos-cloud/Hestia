/**
 * 0.2.9 — materiais profissionais no render: o que o app exporta ao motor para cortina translúcida, tecidos e água
 * da piscina. Valores literais do catálogo único (`comp_tecido_*`) e do material padrão `mat_agua`.
 */
import { DEFAULT_MATERIALS, deMaterialDoProjeto, materialDoCatalogoUnico, paraSceneMaterial, type Material } from '@hestia/model';
import { validateSceneMaterial133 } from '@hestia/plugin-api';
import { MATERIAIS_DE_COMPONENTE } from '@hestia/render';
import { describe, expect, it } from 'vitest';
import { resolverMaterial, type ContextoMaterial } from './resolverMaterial.ts';
import { materialDaCena } from './sceneExport.ts';

function contexto(materiais: Record<string, Material> = {}): ContextoMaterial {
  return {
    materiais,
    componentes: MATERIAIS_DE_COMPONENTE,
    vidro: {},
    assets: {},
    catalogo: null,
    base: '',
    procedurais: true,
    acabamentosProcedurais: new Set(Object.keys(MATERIAIS_DE_COMPONENTE)),
  };
}

const componente = (id: string) => resolverMaterial(contexto(), { tipo: 'componente', materialId: id })!;
const agua = (): Material => DEFAULT_MATERIALS.find((m) => m.id === 'mat_agua')!;

describe('cortina translúcida (voil × blackout)', () => {
  it('voil exporta transmissão difusa 0,6 junto da opacidade 0,35 e do alphaMode blend', () => {
    const r = componente('comp_tecido_voil');
    expect(r.scene.opacity).toBe(0.35);
    expect(r.scene.alphaMode).toBe('blend');
    expect(r.scene.optics).toEqual({ diffuseTransmission: 0.6 });
    expect(validateSceneMaterial133(r.scene)).toEqual([]);
  });

  it('blackout continua opaco: sem transmissão, sem blend', () => {
    const r = componente('comp_tecido_blackout');
    expect(r.scene.opacity).toBe(1);
    expect(r.scene.alphaMode).toBeUndefined();
    expect(r.scene.optics).toBeUndefined();
  });

  it('o apelido mat_voil abre com a MESMA óptica do id canônico', () => {
    const mat = materialDoCatalogoUnico('mat_voil')!;
    expect(mat.aparencia?.transmissao).toBe(0.6);
    const r = resolverMaterial(contexto({ mat_voil: mat }), { tipo: 'projeto', materialId: 'mat_voil' })!;
    expect(r.scene.optics).toEqual({ diffuseTransmission: 0.6 });
    expect(r.scene.opacity).toBe(0.35);
  });

  it('o caminho legado (materialDaCena) leva a mesma óptica', () => {
    const { material } = materialDaCena(materialDoCatalogoUnico('comp_tecido_voil')!, { catalogo: null, base: '' });
    expect(material.optics).toEqual({ diffuseTransmission: 0.6 });
  });
});

describe('aparência dos tecidos no render', () => {
  const casos: Array<[string, { color: string; roughness: number; intensity: number } | undefined]> = [
    ['comp_tecido_veludo', { color: '#6a4a7a', roughness: 0.35, intensity: 0.95 }],
    ['comp_tecido_linho', { color: '#bfb7ab', roughness: 0.55, intensity: 0.5 }],
    ['comp_tecido_camurca', { color: '#a08060', roughness: 0.6, intensity: 0.45 }],
    ['comp_tecido_couro', undefined],
    ['comp_tecido_couro_sintetico', undefined],
  ];
  for (const [id, sheen] of casos) {
    it(`${id}: sheen ${sheen ? 'do catálogo' : 'ausente (couro)'} chega ao contrato`, () => {
      const r = componente(id);
      if (sheen) expect(r.scene.sheen).toEqual(sheen);
      else expect(r.scene.sheen).toBeUndefined();
      expect(r.scene.optics).toBeUndefined();
      expect(validateSceneMaterial133(r.scene)).toEqual([]);
    });
  }

  it('a trama dos tecidos do catálogo usa a mesma escala (ESCALA_TECIDO_M = 0,16 m)', () => {
    for (const id of ['comp_tecido_veludo', 'comp_tecido_couro', 'comp_tecido_voil', 'comp_tecido_blackout']) {
      expect(componente(id).scene.textureMapping?.scaleMeters, id).toBeCloseTo(0.16, 4);
    }
  });
});

describe('água da piscina (mat_agua)', () => {
  it('exporta IOR 1,33, absorção por profundidade e ondulação leve', () => {
    const r = resolverMaterial(contexto({ mat_agua: agua() }), { tipo: 'projeto', materialId: 'mat_agua' })!;
    expect(r.scene.ior).toBe(1.33);
    expect(r.scene.opacity).toBe(0.55);
    expect(r.scene.alphaMode).toBe('blend');
    expect(r.scene.optics).toEqual({
      absorption: { color: '#2a7f8f', distance: 2 },
      ripple: { amplitude: 0.003, wavelength: 0.35, phase: 0 },
    });
    expect(validateSceneMaterial133(r.scene)).toEqual([]);
  });

  it('a fase da onda é o parâmetro de animação: muda o contrato sem mexer no resto', () => {
    const m = agua();
    const animada: Material = { ...m, aparencia: { ...m.aparencia, ondas: { ...m.aparencia!.ondas!, fase: 1.5 } } };
    const a = paraSceneMaterial('mat_agua', deMaterialDoProjeto(m));
    const b = paraSceneMaterial('mat_agua', deMaterialDoProjeto(animada));
    expect(b.optics?.ripple?.phase).toBe(1.5);
    expect({ ...b, optics: undefined }).toEqual({ ...a, optics: undefined });
  });

  it('o caminho legado também leva IOR e óptica', () => {
    const { material } = materialDaCena(agua(), { catalogo: null, base: '' });
    expect(material.ior).toBe(1.33);
    expect(material.optics?.absorption).toEqual({ color: '#2a7f8f', distance: 2 });
  });

  it('material comum de projeto não ganha óptica nem IOR (saída de antes)', () => {
    const tinta = DEFAULT_MATERIALS.find((m) => m.id === 'mat_tinta')!;
    const s = paraSceneMaterial('mat_tinta', deMaterialDoProjeto(tinta));
    expect(s.optics).toBeUndefined();
    expect(s.ior).toBeUndefined();
    const { material } = materialDaCena(tinta, { catalogo: null, base: '' });
    expect('optics' in material).toBe(false);
    expect('ior' in material).toBe(false);
  });
});
