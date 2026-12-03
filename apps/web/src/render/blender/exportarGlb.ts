/**
 * Exportador glTF 2.0 binario (.glb) a partir do mesmo conteudo de cena do render (`SceneContentComLuzes` / `SceneSnapshot`).
 *
 * Converte coordenadas destras Z-up do Hestia (metros) para o sistema Y-up do glTF 2.0 (tambem em metros):
 *   (x, y, z)_Zup -> (x, z, -y)_Yup   (det = +1, preserva enrolamento dos triangulos).
 * Preserva malhas compartilhadas (`mesh.hash`), materiais PBR metallic-roughness, vidro com
 * `KHR_materials_transmission` + `KHR_materials_ior`, emissivos com `KHR_materials_emissive_strength`,
 * luzes via `KHR_lights_punctual` (mais metadados completos de area em `extras.hestiaLight`) e camera ativa.
 */

import type { Project } from '@hestia/model';
import type {
  RenderCamera,
  SceneCamera,
  SceneEntity,
  SceneLight,
  SceneMaterial,
  SceneMesh,
  SceneSnapshot,
  SceneTexture,
} from '@hestia/plugin-api';
import type { SceneContentComLuzes } from '../../plugins/sceneExport.ts';
import { montarCenaDoProjeto } from '../integracao/cenaHost.ts';
import { cameraDaCenaDoProjeto } from '../integracao/exportarCenaProjeto.ts';
import { cameraInicial } from '../camera/orbit.ts';

/** Bytes brutos de imagem embutidos no chunk BIN do .glb. */
export interface TexturaBytesGlb {
  bytes: Uint8Array;
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
}

export interface OpcoesGlb {
  camera?: RenderCamera | SceneCamera;
  texturasBytes?: ReadonlyMap<string, TexturaBytesGlb>;
  generator?: string;
}

export interface ResumoGlb {
  malhas: number;
  nos: number;
  materiais: number;
  texturas: number;
  luzes: number;
  triangulos: number;
  temCamera: boolean;
}

export interface ResultadoGlb {
  bytes: Uint8Array;
  resumo: ResumoGlb;
}

const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_VERSION = 2;
const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"

const COMP_UNSIGNED_SHORT = 5123;
const COMP_UNSIGNED_INT = 5125;
const COMP_FLOAT = 5126;

const TARGET_ARRAY_BUFFER = 34962;
const TARGET_ELEMENT_ARRAY_BUFFER = 34963;

const TEXTURE_MAG_LINEAR = 9729;
const TEXTURE_MIN_LINEAR_MIPMAP_LINEAR = 9987;
const WRAP_REPEAT = 10497;
const WRAP_CLAMP_TO_EDGE = 33071;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

function srgbByteToLinear(v8: number): number {
  const c = v8 / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function hexSrgbParaLinear(hex: string, fallback: [number, number, number] = [0.8, 0.8, 0.8]): [number, number, number] {
  const h = hex.trim().replace(/^#/, '');
  const full = h.length === 3 ? `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
  return [
    srgbByteToLinear(parseInt(full.slice(0, 2), 16)),
    srgbByteToLinear(parseInt(full.slice(2, 4), 16)),
    srgbByteToLinear(parseInt(full.slice(4, 6), 16)),
  ];
}

const zero = (v: number): number => (Object.is(v, -0) ? 0 : v);

/** Z-up (Hestia) -> Y-up (glTF 2.0): (x, y, z) -> (x, z, -y). */
function zupParaYup(x: number, y: number, z: number): [number, number, number] {
  return [zero(x), zero(z), zero(-y)];
}

function normalizarVec3(x: number, y: number, z: number, fallback: [number, number, number]): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len < 1e-8) return fallback;
  return [x / len, y / len, z / len];
}

function cross(a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Quaternion [x, y, z, w] para base ortonormal com eixos locais X=right, Y=up, Z=back. */
function quatDeBase(
  right: readonly [number, number, number],
  up: readonly [number, number, number],
  back: readonly [number, number, number],
): [number, number, number, number] {
  const m00 = right[0], m01 = up[0], m02 = back[0];
  const m10 = right[1], m11 = up[1], m12 = back[1];
  const m20 = right[2], m21 = up[2], m22 = back[2];
  const trace = m00 + m11 + m22;
  let qx: number, qy: number, qz: number, qw: number;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1.0) * 2;
    qw = 0.25 * s;
    qx = (m21 - m12) / s;
    qy = (m02 - m20) / s;
    qz = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    qw = (m21 - m12) / s;
    qx = 0.25 * s;
    qy = (m01 + m10) / s;
    qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    qw = (m02 - m20) / s;
    qx = (m01 + m10) / s;
    qy = 0.25 * s;
    qz = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    qw = (m10 - m01) / s;
    qx = (m02 + m20) / s;
    qy = (m12 + m21) / s;
    qz = 0.25 * s;
  }
  const n = Math.hypot(qx, qy, qz, qw) || 1;
  return [qx / n, qy / n, qz / n, qw / n];
}

/** Orientacao glTF (-Z = direcao, +Y = upRef). */
function quatParaDirecao(
  dirYup: readonly [number, number, number],
  upPreferidoYup: readonly [number, number, number] = [0, 1, 0],
): [number, number, number, number] {
  const fwd = normalizarVec3(dirYup[0], dirYup[1], dirYup[2], [0, 0, -1]);
  let upRef = normalizarVec3(upPreferidoYup[0], upPreferidoYup[1], upPreferidoYup[2], [0, 1, 0]);
  const dot = Math.abs(fwd[0] * upRef[0] + fwd[1] * upRef[1] + fwd[2] * upRef[2]);
  if (dot > 0.998) {
    upRef = Math.abs(fwd[2]) < 0.9 ? [0, 0, -1] : [1, 0, 0];
  }
  const rightRaw = cross(fwd, upRef);
  const right = normalizarVec3(rightRaw[0], rightRaw[1], rightRaw[2], [1, 0, 0]);
  const realUpRaw = cross(right, fwd);
  const realUp = normalizarVec3(realUpRaw[0], realUpRaw[1], realUpRaw[2], [0, 1, 0]);
  const back: [number, number, number] = [-fwd[0], -fwd[1], -fwd[2]];
  return quatDeBase(right, realUp, back);
}

function ehIdentidade(m: readonly number[]): boolean {
  if (m.length !== 16) return true;
  const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let i = 0; i < 16; i += 1) {
    if (Math.abs((m[i] ?? 0) - id[i]!) > 1e-6) return false;
  }
  return true;
}

/** Converte matriz 4x4 column-major de Z-up para Y-up: M' = R * M * R^T. */
function matrizZupParaYup(m: readonly number[]): number[] {
  // R_3x3 em colunas: [1,0,0], [0,0,-1], [0,1,0]
  // R * A transforma cada coluna c -> [c0, c2, -c1]
  // A * R^T transforma cada linha r -> [r0, r2, -r1]
  const out = new Array<number>(16).fill(0);
  const colPerm = [0, 2, 1, 3];
  const colSign = [1, 1, -1, 1];
  const rowPerm = [0, 2, 1, 3];
  const rowSign = [1, 1, -1, 1];
  for (let c = 0; c < 4; c += 1) {
    const srcC = colPerm[c]!;
    const cs = colSign[c]!;
    for (let r = 0; r < 4; r += 1) {
      const srcR = rowPerm[r]!;
      const rs = rowSign[r]!;
      out[c * 4 + r] = zero((m[srcC * 4 + srcR] ?? 0) * rs * cs);
    }
  }
  return out;
}

/** Construtor de buffer binario alinhado a 4 bytes. */
class BinBuilder {
  private chunks: Uint8Array[] = [];
  private offset = 0;

  appendAligned(bytes: Uint8Array): { byteOffset: number; byteLength: number } {
    const pad = (4 - (this.offset % 4)) % 4;
    if (pad > 0) {
      this.chunks.push(new Uint8Array(pad));
      this.offset += pad;
    }
    const byteOffset = this.offset;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    this.chunks.push(copy);
    this.offset += copy.byteLength;
    return { byteOffset, byteLength: copy.byteLength };
  }

  finish(): Uint8Array {
    const pad = (4 - (this.offset % 4)) % 4;
    const total = this.offset + pad;
    const out = new Uint8Array(total);
    let cursor = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, cursor);
      cursor += chunk.byteLength;
    }
    return out;
  }
}

function u16Bytes(arr: readonly number[]): Uint8Array {
  const buf = new ArrayBuffer(arr.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < arr.length; i += 1) view.setUint16(i * 2, arr[i]!, true);
  return new Uint8Array(buf);
}

function u32Bytes(arr: readonly number[]): Uint8Array {
  const buf = new ArrayBuffer(arr.length * 4);
  const view = new DataView(buf);
  for (let i = 0; i < arr.length; i += 1) view.setUint32(i * 4, arr[i]!, true);
  return new Uint8Array(buf);
}

function f32Bytes(arr: readonly number[]): Uint8Array {
  const buf = new ArrayBuffer(arr.length * 4);
  const view = new DataView(buf);
  for (let i = 0; i < arr.length; i += 1) view.setFloat32(i * 4, arr[i]!, true);
  return new Uint8Array(buf);
}

/** Gera UVs planares simples em coordenadas Y-up quando o material tem textura e a malha nao trouxe `uvs`. */
function gerarUvsPlanares(positionsYup: readonly number[], indices: readonly number[]): number[] {
  const count = Math.floor(positionsYup.length / 3);
  const uvs = new Array<number>(count * 2).fill(0);
  const atribuido = new Uint8Array(count);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i]!, i1 = indices[i + 1]!, i2 = indices[i + 2]!;
    if (i0 >= count || i1 >= count || i2 >= count) continue;
    const ax = positionsYup[i0 * 3]!, ay = positionsYup[i0 * 3 + 1]!, az = positionsYup[i0 * 3 + 2]!;
    const bx = positionsYup[i1 * 3]! - ax, by = positionsYup[i1 * 3 + 1]! - ay, bz = positionsYup[i1 * 3 + 2]! - az;
    const cx = positionsYup[i2 * 3]! - ax, cy = positionsYup[i2 * 3 + 1]! - ay, cz = positionsYup[i2 * 3 + 2]! - az;
    const nx = Math.abs(by * cz - bz * cy);
    const ny = Math.abs(bz * cx - bx * cz);
    const nz = Math.abs(bx * cy - by * cx);
    for (const vi of [i0, i1, i2]) {
      if (atribuido[vi]) continue;
      const vx = positionsYup[vi * 3]!, vy = positionsYup[vi * 3 + 1]!, vz = positionsYup[vi * 3 + 2]!;
      if (ny >= nx && ny >= nz) {
        // Face horizontal (piso/teto): usa plano X, -Z (= X, Y do Z-up)
        uvs[vi * 2] = vx;
        uvs[vi * 2 + 1] = -vz;
      } else if (nz >= nx) {
        // Parede voltada para norte/sul
        uvs[vi * 2] = vx;
        uvs[vi * 2 + 1] = vy;
      } else {
        // Parede voltada para leste/oeste
        uvs[vi * 2] = -vz;
        uvs[vi * 2 + 1] = vy;
      }
      atribuido[vi] = 1;
    }
  }
  return uvs;
}

/** Exporta `SceneContentComLuzes` ou `SceneSnapshot` para glTF 2.0 binario (.glb). */
export function exportarCenaParaGlb(cena: SceneContentComLuzes | SceneSnapshot, opcoes: OpcoesGlb = {}): ResultadoGlb {
  const bin = new BinBuilder();
  const bufferViews: Array<Record<string, unknown>> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const images: Array<Record<string, unknown>> = [];
  const samplers: Array<Record<string, unknown>> = [];
  const textures: Array<Record<string, unknown>> = [];
  const materials: Array<Record<string, unknown>> = [];
  const meshes: Array<Record<string, unknown>> = [];
  const nodes: Array<Record<string, unknown>> = [];
  const cameras: Array<Record<string, unknown>> = [];
  const khrLights: Array<Record<string, unknown>> = [];
  const extensionsUsed = new Set<string>();
  const sceneNodeIndices: number[] = [];

  const addBufferView = (bytes: Uint8Array, target?: number): number => {
    const { byteOffset, byteLength } = bin.appendAligned(bytes);
    const view: Record<string, unknown> = { buffer: 0, byteOffset, byteLength };
    if (target !== undefined) view.target = target;
    bufferViews.push(view);
    return bufferViews.length - 1;
  };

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
  const texBytesMap = opcoes.texturasBytes;
  if (texBytesMap && texBytesMap.size > 0) {
    for (const st of cena.textures) {
      const payload = texBytesMap.get(st.id);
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

    let textureTransform: Record<string, unknown> | null = null;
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

    const wrapTexInfo = (index: number, extras: Record<string, unknown> = {}): Record<string, unknown> => ({
      index,
      ...extras,
      ...(textureTransform ? { extensions: textureTransform } : {}),
    });

    const pbr: Record<string, unknown> = {
      baseColorFactor: [rgb[0], rgb[1], rgb[2], ehVidro ? 1.0 : clamp01(mat.opacity)],
      metallicFactor: clamp01(mat.metalness ?? 0),
      roughnessFactor: roughTex !== null ? 1.0 : clamp01(1 - mat.gloss),
    };
    if (baseColorTex !== null) pbr.baseColorTexture = wrapTexInfo(baseColorTex);
    if (roughTex !== null) pbr.metallicRoughnessTexture = wrapTexInfo(roughTex);

    const gltfMat: Record<string, unknown> = {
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
          ...(gltfMat.extensions as Record<string, unknown> | undefined),
          KHR_materials_emissive_strength: { emissiveStrength: mat.emissive.intensity },
        };
      }
    }

    materials.push(gltfMat);
    materialIdxPorId.set(mat.id, materials.length - 1);
  }

  // Indice de malhas completas por hash para resolver instancias `shared: true`.
  const malhaFontePorHash = new Map<string, SceneMesh>();
  for (const e of cena.entities) {
    if (!e.visible || !e.mesh || e.mesh.shared) continue;
    if (e.mesh.positions.length > 0 && !malhaFontePorHash.has(e.mesh.hash)) {
      malhaFontePorHash.set(e.mesh.hash, e.mesh);
    }
  }

  let triangulosTotais = 0;
  const gltfMeshPorHash = new Map<string, number>();

  const construirMeshGltf = (nome: string, src: SceneMesh): number | null => {
    const existente = gltfMeshPorHash.get(src.hash);
    if (existente !== undefined) return existente;
    const vertCount = Math.floor(src.positions.length / 3);
    if (vertCount === 0 || src.indices.length < 3) return null;

    const posYup = new Array<number>(vertCount * 3);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < vertCount; i += 1) {
      const [gx, gy, gz] = zupParaYup(src.positions[i * 3]!, src.positions[i * 3 + 1]!, src.positions[i * 3 + 2]!);
      posYup[i * 3] = gx;
      posYup[i * 3 + 1] = gy;
      posYup[i * 3 + 2] = gz;
      if (gx < minX) minX = gx;
      if (gy < minY) minY = gy;
      if (gz < minZ) minZ = gz;
      if (gx > maxX) maxX = gx;
      if (gy > maxY) maxY = gy;
      if (gz > maxZ) maxZ = gz;
    }

    const posBv = addBufferView(f32Bytes(posYup), TARGET_ARRAY_BUFFER);
    accessors.push({
      bufferView: posBv,
      componentType: COMP_FLOAT,
      count: vertCount,
      type: 'VEC3',
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });
    const posAcc = accessors.length - 1;

    let normAcc: number | null = null;
    if (src.normals && src.normals.length === src.positions.length) {
      const normYup = new Array<number>(vertCount * 3);
      for (let i = 0; i < vertCount; i += 1) {
        const [gx, gy, gz] = zupParaYup(src.normals[i * 3]!, src.normals[i * 3 + 1]!, src.normals[i * 3 + 2]!);
        normYup[i * 3] = gx;
        normYup[i * 3 + 1] = gy;
        normYup[i * 3 + 2] = gz;
      }
      const normBv = addBufferView(f32Bytes(normYup), TARGET_ARRAY_BUFFER);
      accessors.push({ bufferView: normBv, componentType: COMP_FLOAT, count: vertCount, type: 'VEC3' });
      normAcc = accessors.length - 1;
    }

    const grupos = src.groups.length > 0 ? src.groups : [{ start: 0, count: src.indices.length, materialId: null }];
    const algumGrupoTemTextura = grupos.some((g) => {
      const m = g.materialId ? materialPorId.get(g.materialId) : undefined;
      return Boolean(m?.textures && m.textures.length > 0);
    });

    let uvAcc: number | null = null;
    if (src.uvs && src.uvs.length === vertCount * 2) {
      const uvBv = addBufferView(f32Bytes(src.uvs), TARGET_ARRAY_BUFFER);
      accessors.push({ bufferView: uvBv, componentType: COMP_FLOAT, count: vertCount, type: 'VEC2' });
      uvAcc = accessors.length - 1;
    } else if (algumGrupoTemTextura) {
      const uvsPlan = gerarUvsPlanares(posYup, src.indices);
      const uvBv = addBufferView(f32Bytes(uvsPlan), TARGET_ARRAY_BUFFER);
      accessors.push({ bufferView: uvBv, componentType: COMP_FLOAT, count: vertCount, type: 'VEC2' });
      uvAcc = accessors.length - 1;
    }

    const usarU16 = vertCount <= 65535;
    const primitives: Array<Record<string, unknown>> = [];
    for (const g of grupos) {
      if (g.count < 3) continue;
      const slice = src.indices.slice(g.start, g.start + g.count);
      if (slice.length < 3) continue;
      const idxBv = addBufferView(usarU16 ? u16Bytes(slice) : u32Bytes(slice), TARGET_ELEMENT_ARRAY_BUFFER);
      accessors.push({
        bufferView: idxBv,
        componentType: usarU16 ? COMP_UNSIGNED_SHORT : COMP_UNSIGNED_INT,
        count: slice.length,
        type: 'SCALAR',
      });
      const idxAcc = accessors.length - 1;
      const attrs: Record<string, number> = { POSITION: posAcc };
      if (normAcc !== null) attrs.NORMAL = normAcc;
      if (uvAcc !== null) attrs.TEXCOORD_0 = uvAcc;
      const matIdx = g.materialId ? materialIdxPorId.get(g.materialId) : undefined;
      primitives.push({
        attributes: attrs,
        indices: idxAcc,
        ...(matIdx !== undefined ? { material: matIdx } : {}),
      });
      triangulosTotais += Math.floor(slice.length / 3);
    }
    if (primitives.length === 0) return null;
    meshes.push({ name: nome, primitives });
    const meshIdx = meshes.length - 1;
    gltfMeshPorHash.set(src.hash, meshIdx);
    return meshIdx;
  };

  for (const entity of cena.entities) {
    if (!entity.visible || !entity.mesh) continue;
    const fonte = entity.mesh.shared ? (malhaFontePorHash.get(entity.mesh.hash) ?? entity.mesh) : entity.mesh;
    const meshIdx = construirMeshGltf(entity.name || entity.id, fonte);
    if (meshIdx === null) continue;
    const node: Record<string, unknown> = {
      name: entity.name || entity.id,
      mesh: meshIdx,
      extras: { hestiaId: entity.id, hestiaKind: entity.kind },
    };
    if (!ehIdentidade(entity.transform)) {
      node.matrix = matrizZupParaYup(entity.transform);
    }
    nodes.push(node);
    sceneNodeIndices.push(nodes.length - 1);
  }

  // Luzes pontuais / spot / area via KHR_lights_punctual + metadados completos para o Cycles.
  const luzes = (cena.lights ?? []).filter((l: SceneLight) => l.kind !== 'unsupported');
  if (luzes.length > 0) {
    extensionsUsed.add('KHR_lights_punctual');
    for (const luz of luzes) {
      const rgb = hexSrgbParaLinear(luz.color, [1, 1, 1]);
      const posYup = zupParaYup(luz.position.x, luz.position.y, luz.position.z);
      const gltfLight: Record<string, unknown> = {
        name: luz.id,
        color: rgb,
        intensity: Math.max(0, luz.intensity),
        ...(luz.range && luz.range > 0 ? { range: luz.range } : {}),
      };
      let rot: [number, number, number, number] | null = null;
      if (luz.kind === 'spot') {
        const innerDeg = Math.max(0, Math.min(179, luz.innerConeDeg ?? 30));
        const outerDeg = Math.max(innerDeg + 0.1, Math.min(180, luz.outerConeDeg ?? 60));
        gltfLight.type = 'spot';
        gltfLight.spot = {
          innerConeAngle: (innerDeg * 0.5 * Math.PI) / 180,
          outerConeAngle: (outerDeg * 0.5 * Math.PI) / 180,
        };
        const d = luz.direction ?? { x: 0, y: 0, z: -1 };
        rot = quatParaDirecao(zupParaYup(d.x, d.y, d.z), [0, 1, 0]);
      } else if (luz.kind === 'area') {
        // Fallback aproximado para visualizadores glTF genericos; Cycles reconstroi o retangulo exato via extras.hestiaLight.
        const w = Math.max(0.01, luz.width ?? 1);
        const h = Math.max(0.01, luz.height ?? 1);
        gltfLight.type = 'point';
        gltfLight.intensity = Math.max(0, luz.intensity * w * h);
        const d = luz.direction ?? { x: 0, y: 0, z: -1 };
        rot = quatParaDirecao(zupParaYup(d.x, d.y, d.z), [0, 1, 0]);
      } else {
        gltfLight.type = 'point';
      }
      khrLights.push(gltfLight);
      const lightIndex = khrLights.length - 1;
      nodes.push({
        name: luz.id,
        translation: posYup,
        ...(rot ? { rotation: rot } : {}),
        extensions: { KHR_lights_punctual: { light: lightIndex } },
        extras: {
          hestiaLight: {
            id: luz.id,
            kind: luz.kind,
            color: luz.color,
            intensity: luz.intensity,
            unit: luz.unit,
            ...(luz.innerConeDeg !== undefined ? { innerConeDeg: luz.innerConeDeg } : {}),
            ...(luz.outerConeDeg !== undefined ? { outerConeDeg: luz.outerConeDeg } : {}),
            ...(luz.width !== undefined ? { width: luz.width } : {}),
            ...(luz.height !== undefined ? { height: luz.height } : {}),
            ...(luz.visibleLamp !== undefined ? { visibleLamp: luz.visibleLamp } : {}),
            ...(luz.lampRadius !== undefined ? { lampRadius: luz.lampRadius } : {}),
            castShadow: luz.castShadow,
          },
        },
      });
      sceneNodeIndices.push(nodes.length - 1);
    }
  }

  // Camera principal da cena.
  const cam = opcoes.camera ?? ('camera' in cena ? cena.camera : undefined);
  if (cam) {
    const posYup = zupParaYup(cam.position.x, cam.position.y, cam.position.z);
    const tgtYup = zupParaYup(cam.target.x, cam.target.y, cam.target.z);
    const upYup = zupParaYup(cam.up.x, cam.up.y, cam.up.z);
    const fwdYup: [number, number, number] = [tgtYup[0] - posYup[0], tgtYup[1] - posYup[1], tgtYup[2] - posYup[2]];
    const znear = Math.max(0.01, cam.near);
    const zfar = Math.max(znear + 1, cam.far);
    if (cam.projection === 'orthographic') {
      const ymag = Math.max(0.05, cam.orthoHeight * 0.5);
      cameras.push({
        name: 'HestiaCamera',
        type: 'orthographic',
        orthographic: { xmag: ymag * (16 / 9), ymag, znear, zfar },
      });
    } else {
      cameras.push({
        name: 'HestiaCamera',
        type: 'perspective',
        perspective: { yfov: cam.fovY, znear, zfar },
      });
    }
    nodes.push({
      name: 'HestiaCamera',
      camera: 0,
      translation: posYup,
      rotation: quatParaDirecao(fwdYup, upYup),
    });
    sceneNodeIndices.push(nodes.length - 1);
  }

  const binBytes = bin.finish();
  const gltf: Record<string, unknown> = {
    asset: {
      version: '2.0',
      generator: opcoes.generator ?? 'Hestia BIM glTF 2.0 Exporter',
      extras: { units: 'meters', upAxis: 'Y' },
    },
    scene: 0,
    scenes: [{ name: cena.projectName || 'Hestia', nodes: sceneNodeIndices }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBytes.byteLength }],
  };
  if (cameras.length > 0) gltf.cameras = cameras;
  if (images.length > 0) gltf.images = images;
  if (samplers.length > 0) gltf.samplers = samplers;
  if (textures.length > 0) gltf.textures = textures;
  if (extensionsUsed.size > 0) gltf.extensionsUsed = [...extensionsUsed].sort();
  if (khrLights.length > 0) gltf.extensions = { KHR_lights_punctual: { lights: khrLights } };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonChunkLen = jsonRaw.byteLength + jsonPad;
  const binChunkLen = binBytes.byteLength;
  const totalBytes = 12 + 8 + jsonChunkLen + (binChunkLen > 0 ? 8 + binChunkLen : 0);

  const out = new Uint8Array(totalBytes);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, GLB_MAGIC, true);
  dv.setUint32(4, GLB_VERSION, true);
  dv.setUint32(8, totalBytes, true);

  let cursor = 12;
  dv.setUint32(cursor, jsonChunkLen, true);
  dv.setUint32(cursor + 4, CHUNK_JSON, true);
  cursor += 8;
  out.set(jsonRaw, cursor);
  for (let i = 0; i < jsonPad; i += 1) out[cursor + jsonRaw.byteLength + i] = 0x20;
  cursor += jsonChunkLen;

  if (binChunkLen > 0) {
    dv.setUint32(cursor, binChunkLen, true);
    dv.setUint32(cursor + 4, CHUNK_BIN, true);
    cursor += 8;
    out.set(binBytes, cursor);
  }

  return {
    bytes: out,
    resumo: {
      malhas: meshes.length,
      nos: nodes.length,
      materiais: materials.length,
      texturas: textures.length,
      luzes: khrLights.length,
      triangulos: triangulosTotais,
      temCamera: cameras.length > 0,
    },
  };
}

/** Decodifica cabecalho e JSON de um `.glb` (util em testes e diagnostico). */
export function parsearGlb(bytes: Uint8Array): { json: Record<string, unknown>; bin: Uint8Array } {
  if (bytes.byteLength < 20) throw new Error('GLB muito curto');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== GLB_MAGIC) throw new Error('magic GLB invalido');
  if (dv.getUint32(4, true) !== GLB_VERSION) throw new Error('versao glTF diferente de 2');
  const len = dv.getUint32(8, true);
  if (len !== bytes.byteLength) throw new Error(`tamanho GLB divergente: ${len} != ${bytes.byteLength}`);
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== CHUNK_JSON) throw new Error('primeiro chunk nao e JSON');
  const jsonText = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen));
  const json = JSON.parse(jsonText) as Record<string, unknown>;
  const binHeader = 20 + jsonLen;
  let bin = new Uint8Array(0);
  if (binHeader + 8 <= bytes.byteLength) {
    const binLen = dv.getUint32(binHeader, true);
    if (dv.getUint32(binHeader + 4, true) !== CHUNK_BIN) throw new Error('segundo chunk nao e BIN');
    bin = bytes.subarray(binHeader + 8, binHeader + 8 + binLen);
  }
  return { json, bin };
}

/** Exporta um `Project` completo para `.glb` usando a mesma montagem de cena do render (`montarCenaDoProjeto`). */
export function exportarProjetoParaGlb(
  project: Project,
  opcoes: { camera?: RenderCamera; texturasBytes?: ReadonlyMap<string, TexturaBytesGlb>; revision?: number } = {},
): ResultadoGlb {
  const cena = montarCenaDoProjeto(project, {
    camera: opcoes.camera ?? cameraInicial(null),
    revision: opcoes.revision ?? 1,
    projectId: `projeto:${project.name}`,
  });
  const camera = opcoes.camera ?? cameraDaCenaDoProjeto(project, cena);
  return exportarCenaParaGlb(cena, { camera, texturasBytes: opcoes.texturasBytes });
}
