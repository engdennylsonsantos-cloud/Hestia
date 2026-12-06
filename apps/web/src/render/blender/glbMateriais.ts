/**
 * Materiais do exportador `.glb` (`glbCore.ts`, limite de linhas de `docs/01 §9`): imagens,
 * samplers, texturas e materiais PBR (vidro, emissivo, alpha mask) na ordem do documento glTF.
 */

import type { SceneMaterial, SceneTexture } from '@hestia/plugin-api';
import type { SceneContentComLuzes } from '../../plugins/sceneExport.ts';
import { clamp01, hexSrgbParaLinear } from './glbMatematica.ts';
import type { GltfJson, TexturaBytesGlb } from './glbTipos.ts';

const TEXTURE_MAG_LINEAR = 9729;
const TEXTURE_MIN_LINEAR_MIPMAP_LINEAR = 9987;
const WRAP_REPEAT = 10497;
const WRAP_CLAMP_TO_EDGE = 33071;

/** Arrays do documento glTF que os materiais preenchem (as posições importam para o hash do `.glb`). */
export interface EstadoGltfMateriais {
  bufferViews: GltfJson[];
  images: GltfJson[];
  samplers: GltfJson[];
  textures: GltfJson[];
  materials: GltfJson[];
  extensionsUsed: Set<string>;
}

export interface MapasDeMateriais {
  materialPorId: Map<string, SceneMaterial>;
  materialIdxPorId: Map<string, number>;
}

/**
 * Constrói imagens/samplers/texturas/materiais e devolve os mapas id → material usados pelas malhas.
 * `addBufferView` grava os bytes de textura no chunk BIN (o núcleo é dono do binário).
 */
export function construirMateriais(
  cena: Pick<SceneContentComLuzes, 'materials' | 'textures'>,
  texturasBytes: ReadonlyMap<string, TexturaBytesGlb> | undefined,
  gltf: EstadoGltfMateriais,
  addBufferView: (bytes: Uint8Array) => number,
): MapasDeMateriais {
  const { images, samplers, textures, materials, extensionsUsed } = gltf;

  // Samplers (0 = repeat, 1 = clamp) apenas se houver imagens carregadas.
  const samplerPorRepeat = new Map<boolean, number>();
  const samplerPara = (repeat: boolean): number => {
    const existente = samplerPorRepeat.get(repeat);
    if (existente !== undefined) return existente;
    const wrap = repeat ? WRAP_REPEAT : WRAP_CLAMP_TO_EDGE;
    samplers.push({
      magFilter: TEXTURE_MAG_LINEAR,
      minFilter: TEXTURE_MIN_LINEAR_MIPMAP_LINEAR,
      wrapS: wrap,
      wrapT: wrap,
    });
    const idx = samplers.length - 1;
    samplerPorRepeat.set(repeat, idx);
    return idx;
  };

  const sceneTexturePorId = new Map<string, SceneTexture>();
  for (const t of cena.textures) sceneTexturePorId.set(t.id, t);

  const imageIdxPorId = new Map<string, number>();
  if (texturasBytes && texturasBytes.size > 0) {
    for (const st of cena.textures) {
      const payload = texturasBytes.get(st.id);
      if (!payload || payload.bytes.byteLength === 0) continue;
      const bv = addBufferView(payload.bytes);
      images.push({ name: st.id, bufferView: bv, mimeType: payload.mime });
      imageIdxPorId.set(st.id, images.length - 1);
    }
  }

  const gltfTexPorChave = new Map<string, number>();
  const texturaPara = (texId: string, repeat: boolean): number | null => {
    const image = imageIdxPorId.get(texId);
    if (image === undefined) return null;
    const chave = `${texId}|${repeat ? 1 : 0}`;
    const existe = gltfTexPorChave.get(chave);
    if (existe !== undefined) return existe;
    textures.push({ sampler: samplerPara(repeat), source: image, name: texId });
    const idx = textures.length - 1;
    gltfTexPorChave.set(chave, idx);
    return idx;
  };

  const materialPorId = new Map<string, SceneMaterial>();
  for (const m of cena.materials) materialPorId.set(m.id, m);

  const materialIdxPorId = new Map<string, number>();
  for (const mat of cena.materials) {
    const rgb = hexSrgbParaLinear(mat.color);
    const repeat = mat.textureMapping?.repeat ?? true;
    const ehVidro = mat.opacity < 0.999 && mat.alphaMode !== 'mask';
    const slots = mat.textures ?? [];
    const slotId = (s: 'color' | 'normal' | 'roughness' | 'metalness' | 'ao' | 'emissive' | 'height'): string | undefined =>
      slots.find((item) => item.slot === s)?.textureId;

    const colorTexId = slotId('color');
    const normalTexId = slotId('normal');
    const roughTexId = slotId('roughness');
    const aoTexId = slotId('ao');
    const emissiveTexId = slotId('emissive');

    const baseColorTex = colorTexId ? texturaPara(colorTexId, repeat) : null;
    const normalTex = normalTexId ? texturaPara(normalTexId, repeat) : null;
    const roughTex = roughTexId ? texturaPara(roughTexId, repeat) : null;
    const aoTex = aoTexId ? texturaPara(aoTexId, repeat) : null;
    const emissiveTex = emissiveTexId ? texturaPara(emissiveTexId, repeat) : null;

    let textureTransform: GltfJson | null = null;
    if (mat.textureMapping && (baseColorTex !== null || normalTex !== null || roughTex !== null || aoTex !== null || emissiveTex !== null)) {
      const m = mat.textureMapping;
      const sx = Math.abs(m.scaleMeters) > 1e-6 ? 1 / m.scaleMeters : 1;
      const rotRad = ((m.rotationDeg ?? 0) * Math.PI) / 180;
      const ox = (m.offsetMeters?.[0] ?? 0) * sx;
      const oy = (m.offsetMeters?.[1] ?? 0) * sx;
      if (Math.abs(sx - 1) > 1e-6 || Math.abs(rotRad) > 1e-6 || Math.abs(ox) > 1e-6 || Math.abs(oy) > 1e-6) {
        extensionsUsed.add('KHR_texture_transform');
        textureTransform = {
          KHR_texture_transform: {
            scale: [sx, sx],
            ...(Math.abs(rotRad) > 1e-6 ? { rotation: rotRad } : {}),
            ...(Math.abs(ox) > 1e-6 || Math.abs(oy) > 1e-6 ? { offset: [ox, oy] } : {}),
          },
        };
      }
    }

    const wrapTexInfo = (index: number, extras: GltfJson = {}): GltfJson => ({
      index,
      ...extras,
      ...(textureTransform ? { extensions: textureTransform } : {}),
    });

    const pbr: GltfJson = {
      baseColorFactor: [rgb[0], rgb[1], rgb[2], ehVidro ? 1.0 : clamp01(mat.opacity)],
      metallicFactor: clamp01(mat.metalness ?? 0),
      roughnessFactor: roughTex !== null ? 1.0 : clamp01(1 - mat.gloss),
    };
    if (baseColorTex !== null) pbr.baseColorTexture = wrapTexInfo(baseColorTex);
    if (roughTex !== null) pbr.metallicRoughnessTexture = wrapTexInfo(roughTex);

    const gltfMat: GltfJson = {
      name: mat.name || mat.id,
      pbrMetallicRoughness: pbr,
      ...(mat.doubleSided ? { doubleSided: true } : {}),
    };
    if (normalTex !== null) {
      gltfMat.normalTexture = wrapTexInfo(normalTex, mat.normalScale !== undefined ? { scale: mat.normalScale } : {});
    }
    if (aoTex !== null) gltfMat.occlusionTexture = wrapTexInfo(aoTex);
    if (emissiveTex !== null) gltfMat.emissiveTexture = wrapTexInfo(emissiveTex);

    if (mat.alphaMode === 'mask') {
      gltfMat.alphaMode = 'MASK';
      gltfMat.alphaCutoff = mat.alphaCutoff ?? 0.5;
    } else if (ehVidro) {
      extensionsUsed.add('KHR_materials_transmission');
      extensionsUsed.add('KHR_materials_ior');
      gltfMat.extensions = {
        KHR_materials_transmission: { transmissionFactor: clamp01(1 - mat.opacity) },
        KHR_materials_ior: { ior: mat.ior && mat.ior >= 1 ? mat.ior : 1.5 },
      };
    }

    if (mat.emissive && mat.emissive.intensity > 0) {
      const er = hexSrgbParaLinear(mat.emissive.color);
      gltfMat.emissiveFactor = er;
      if (Math.abs(mat.emissive.intensity - 1) > 1e-4) {
        extensionsUsed.add('KHR_materials_emissive_strength');
        gltfMat.extensions = {
          ...(gltfMat.extensions as GltfJson | undefined),
          KHR_materials_emissive_strength: { emissiveStrength: mat.emissive.intensity },
        };
      }
    }

    materials.push(gltfMat);
    materialIdxPorId.set(mat.id, materials.length - 1);
  }

  return { materialPorId, materialIdxPorId };
}
