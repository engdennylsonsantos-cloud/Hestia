import { describe, expect, it } from 'vitest';
import { ProjectStore, createEmptyProject, makeFloor, makeWall } from '@hestia/model';
import { IDENTITY_MATRIX, SCENE_AXES, SCENE_UNITS, type SceneSnapshot } from '@hestia/plugin-api';
import { exportarCenaParaGlb, exportarProjetoParaGlb, parsearGlb, type TexturaBytesGlb } from './exportarGlb.ts';

// Formas do documento glTF exercitadas abaixo: o exportador devolve JSON livre e os testes fixam
// aqui só os campos do contrato que cada caso verifica (sem `any`).
interface InfoTexturaGltf {
  index: number;
  scale: number;
  extensions: { KHR_texture_transform: { scale: number[] } };
}

interface MaterialTijoloGltf {
  pbrMetallicRoughness: {
    baseColorTexture: InfoTexturaGltf;
    metallicRoughnessTexture: InfoTexturaGltf;
    roughnessFactor: number;
  };
  normalTexture: InfoTexturaGltf;
}

interface MaterialVidroGltf {
  doubleSided: boolean;
  pbrMetallicRoughness: { roughnessFactor: number };
  extensions: {
    KHR_materials_transmission: { transmissionFactor: number };
    KHR_materials_ior: { ior: number };
  };
}

interface MaterialLedGltf {
  emissiveFactor: number[];
  extensions: { KHR_materials_emissive_strength: { emissiveStrength: number } };
}

interface LuzPuntualGltf {
  type: string;
  intensity: number;
  range?: number;
  spot: { innerConeAngle: number; outerConeAngle: number };
}

interface NoGltf {
  translation?: number[];
  rotation?: number[];
  extras: { hestiaLight: { kind: string; width: number; height: number; intensity: number } };
}

interface CameraGltf {
  type: string;
  perspective: { yfov: number };
}

function cenaCompletaParaTeste(): SceneSnapshot {
  // Caixa 1x1x1 m centrada em x=[0,1], y=[2,3] (norte), z=[0,2] (cima) em Z-up.
  const positions = [
    0, 2, 0,
    1, 2, 0,
    1, 3, 0,
    0, 3, 0,
    0, 2, 2,
    1, 2, 2,
    1, 3, 2,
    0, 3, 2,
  ];
  const indices = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
  ];
  return {
    projectId: 'proj-glb',
    projectName: 'Cena Teste GLB',
    revision: 1,
    units: SCENE_UNITS,
    axes: SCENE_AXES,
    entities: [
      {
        id: 'ent-parede',
        kind: 'wall',
        name: 'Parede Sul',
        transform: [...IDENTITY_MATRIX],
        mesh: {
          vertexCount: 8,
          indexCount: indices.length,
          positions,
          indices,
          groups: [
            { start: 0, count: 12, materialId: 'mat-tijolo' },
            { start: 12, count: 12, materialId: 'mat-vidro' },
          ],
          hash: 'hsm-parede-1',
        },
        visible: true,
      },
      {
        id: 'ent-parede-dup',
        kind: 'wall',
        name: 'Parede Clone',
        transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 0, 0, 1],
        mesh: {
          vertexCount: 0,
          indexCount: 0,
          positions: [],
          indices: [],
          groups: [],
          hash: 'hsm-parede-1',
          shared: true,
        },
        visible: true,
      },
      {
        id: 'ent-led',
        kind: 'component',
        name: 'Difusor LED',
        transform: [...IDENTITY_MATRIX],
        mesh: {
          vertexCount: 3,
          indexCount: 3,
          positions: [0, 0, 2.5, 1, 0, 2.5, 0.5, 1, 2.5],
          uvs: [0, 0, 1, 0, 0.5, 1],
          indices: [0, 1, 2],
          groups: [{ start: 0, count: 3, materialId: 'mat-emissivo' }],
          hash: 'hsm-led-1',
        },
        visible: true,
      },
    ],
    materials: [
      {
        id: 'mat-tijolo',
        name: 'Tijolo Aparente',
        color: '#b8684b',
        gloss: 0.25,
        opacity: 1,
        metalness: 0.0,
        normalScale: 0.85,
        textures: [
          { slot: 'color', textureId: 'tex-col' },
          { slot: 'normal', textureId: 'tex-norm' },
          { slot: 'roughness', textureId: 'tex-rough' },
        ],
        textureMapping: {
          scaleMeters: 2,
          rotationDeg: 90,
          offsetMeters: [0.5, 0],
          repeat: true,
        },
      },
      {
        id: 'mat-vidro',
        name: 'Vidro Temperado',
        color: '#d8eef2',
        gloss: 0.96,
        opacity: 0.15,
        ior: 1.52,
        doubleSided: true,
      },
      {
        id: 'mat-emissivo',
        name: 'LED 3000K',
        color: '#ffe6b8',
        gloss: 0.3,
        opacity: 1,
        emissive: { color: '#ffcf80', intensity: 12 },
      },
    ],
    textures: [
      { id: 'tex-col', mime: 'image/png', hash: 'blake3:' + 'a'.repeat(64), uri: 'col.png', colorSpace: 'srgb' },
      { id: 'tex-norm', mime: 'image/png', hash: 'blake3:' + 'b'.repeat(64), uri: 'norm.png', colorSpace: 'linear', normalConvention: 'gl' },
      { id: 'tex-rough', mime: 'image/png', hash: 'blake3:' + 'c'.repeat(64), uri: 'rough.png', colorSpace: 'linear' },
    ],
    lights: [
      {
        id: 'luz:1',
        kind: 'point',
        position: { x: 0.5, y: 1.0, z: 2.4 },
        color: '#fff2e0',
        intensity: 180,
        unit: 'cd',
        range: 8,
        castShadow: true,
      },
      {
        id: 'luz:2',
        kind: 'spot',
        position: { x: 2.0, y: -1.0, z: 2.8 },
        direction: { x: 0, y: 0, z: -1 },
        color: '#ffd8a8',
        intensity: 450,
        unit: 'cd',
        innerConeDeg: 20,
        outerConeDeg: 50,
        lampRadius: 0.05,
        castShadow: true,
      },
      {
        id: 'luz:3',
        kind: 'area',
        position: { x: 1.0, y: 2.0, z: 2.9 },
        direction: { x: 0, y: 0, z: -1 },
        color: '#ffffff',
        intensity: 1200,
        unit: 'cd/m2',
        width: 1.2,
        height: 0.6,
        visibleLamp: false,
        castShadow: true,
      },
    ],
    camera: {
      projection: 'perspective',
      position: { x: 2.5, y: -4.0, z: 1.7 },
      target: { x: 0.5, y: 2.5, z: 1.0 },
      up: { x: 0, y: 0, z: 1 },
      fovY: (45 * Math.PI) / 180,
      orthoHeight: 0,
      near: 0.05,
      far: 200,
    },
    overrides: {},
  };
}

describe('exportarCenaParaGlb — glTF 2.0 (.glb)', () => {
  it('gera binario GLB valido em metros, eixo Y para cima e desduplica malhas compartilhadas', () => {
    const texBytes = new Map<string, TexturaBytesGlb>([
      ['tex-col', { bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]), mime: 'image/png' }],
      ['tex-norm', { bytes: new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8]), mime: 'image/png' }],
      ['tex-rough', { bytes: new Uint8Array([137, 80, 78, 71, 9, 10, 11, 12]), mime: 'image/png' }],
    ]);

    const res = exportarCenaParaGlb(cenaCompletaParaTeste(), { texturasBytes: texBytes });
    expect(res.bytes.byteLength % 4).toBe(0);
    expect(res.resumo).toEqual({
      malhas: 2, // parede + led (parede-dup compartilha hsm-parede-1)
      nos: 7, // 3 entidades + 3 luzes + 1 camera
      materiais: 3,
      texturas: 3,
      luzes: 3,
      triangulos: 9,
      temCamera: true,
    });

    const { json, bin } = parsearGlb(res.bytes);
    expect(bin.byteLength % 4).toBe(0);
    const asset = json.asset as Record<string, unknown>;
    expect(asset.version).toBe('2.0');
    expect(asset.extras).toEqual({ units: 'meters', upAxis: 'Y' });

    const meshes = json.meshes as Array<Record<string, unknown>>;
    expect(meshes).toHaveLength(2);

    const accessors = json.accessors as Array<Record<string, unknown>>;
    // Verifica conversao Z-up -> Y-up no accessor de posicoes da parede:
    // x=[0,1], y_Z=[2,3] -> z_Y=[-3,-2], z_Z=[0,2] -> y_Y=[0,2].
    expect(accessors[0]!.min).toEqual([0, 0, -3]);
    expect(accessors[0]!.max).toEqual([1, 2, -2]);

    const nodes = json.nodes as Array<Record<string, unknown>>;
    // O no duplicado herda o mesmo indice de malha e converte a translacao Z-up (+3,0,0) na matriz glTF.
    expect(nodes[0]!.mesh).toBe(0);
    expect(nodes[1]!.mesh).toBe(0);
    const matDup = nodes[1]!.matrix as number[];
    expect(matDup[12]).toBe(3);
    expect(matDup[13]).toBe(0);
    expect(matDup[14]).toBe(0);

    // Verifica integridade dos bufferViews dentro do chunk BIN.
    const views = json.bufferViews as Array<{ byteOffset: number; byteLength: number }>;
    for (const v of views) {
      expect(v.byteOffset % 4).toBe(0);
      expect(v.byteOffset + v.byteLength).toBeLessThanOrEqual(bin.byteLength);
    }
  });

  it('exporta materiais PBR com texturas embutidas, vidro (transmission/ior) e emissivo', () => {
    const texBytes = new Map<string, TexturaBytesGlb>([
      ['tex-col', { bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]), mime: 'image/png' }],
      ['tex-norm', { bytes: new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8]), mime: 'image/png' }],
      ['tex-rough', { bytes: new Uint8Array([137, 80, 78, 71, 9, 10, 11, 12]), mime: 'image/png' }],
    ]);
    const { json } = parsearGlb(exportarCenaParaGlb(cenaCompletaParaTeste(), { texturasBytes: texBytes }).bytes);

    const extUsed = json.extensionsUsed as string[];
    expect(extUsed).toEqual(
      expect.arrayContaining([
        'KHR_materials_transmission',
        'KHR_materials_ior',
        'KHR_materials_emissive_strength',
        'KHR_lights_punctual',
        'KHR_texture_transform',
      ]),
    );

    const mats = json.materials as [MaterialTijoloGltf, MaterialVidroGltf, MaterialLedGltf];
    const tijolo = mats[0]!;
    expect(tijolo.pbrMetallicRoughness.baseColorTexture.index).toBe(0);
    expect(tijolo.normalTexture.index).toBe(1);
    expect(tijolo.normalTexture.scale).toBeCloseTo(0.85);
    expect(tijolo.pbrMetallicRoughness.metallicRoughnessTexture.index).toBe(2);
    expect(tijolo.pbrMetallicRoughness.baseColorTexture.extensions.KHR_texture_transform.scale).toEqual([0.5, 0.5]);

    const vidro = mats[1]!;
    expect(vidro.doubleSided).toBe(true);
    expect(vidro.pbrMetallicRoughness.roughnessFactor).toBeCloseTo(0.04, 4);
    expect(vidro.extensions.KHR_materials_transmission.transmissionFactor).toBeCloseTo(0.85, 4);
    expect(vidro.extensions.KHR_materials_ior.ior).toBeCloseTo(1.52, 4);

    const led = mats[2]!;
    expect(led.extensions.KHR_materials_emissive_strength.emissiveStrength).toBe(12);
    expect(led.emissiveFactor[0]).toBeGreaterThan(0.9);
  });

  it('exporta KHR_lights_punctual (point, spot, area) e camera Y-up corretamente', () => {
    const { json } = parsearGlb(exportarCenaParaGlb(cenaCompletaParaTeste()).bytes);
    const khr = (json.extensions as { KHR_lights_punctual: { lights: LuzPuntualGltf[] } }).KHR_lights_punctual.lights;
    expect(khr).toHaveLength(3);
    expect(khr[0]).toMatchObject({ type: 'point', intensity: 180, range: 8 });
    expect(khr[1]!.type).toBe('spot');
    expect(khr[1]!.spot.innerConeAngle).toBeCloseTo((10 * Math.PI) / 180, 5);
    expect(khr[1]!.spot.outerConeAngle).toBeCloseTo((25 * Math.PI) / 180, 5);

    const nodes = json.nodes as NoGltf[];
    const spotNode = nodes[4]!;
    // Spot Z-up (2, -1, 2.8) -> Y-up (2, 2.8, 1)
    expect(spotNode.translation).toEqual([2, 2.8, 1]);
    expect(spotNode.extras.hestiaLight.kind).toBe('spot');

    const areaNode = nodes[5]!;
    expect(areaNode.extras.hestiaLight).toMatchObject({
      kind: 'area',
      width: 1.2,
      height: 0.6,
      intensity: 1200,
    });

    const cameras = json.cameras as CameraGltf[];
    expect(cameras).toHaveLength(1);
    expect(cameras[0]!.type).toBe('perspective');
    expect(cameras[0]!.perspective.yfov).toBeCloseTo((45 * Math.PI) / 180, 5);
    const camNode = nodes[6]!;
    // Camera Z-up (2.5, -4, 1.7) -> Y-up (2.5, 1.7, 4)
    expect(camNode.translation).toEqual([2.5, 1.7, 4]);
    expect(camNode.rotation).toHaveLength(4);
  });

  it('exportarProjetoParaGlb exporta um projeto do Hestia pelo pipeline de sceneExport', () => {
    const store = new ProjectStore(createEmptyProject('Projeto GLB'));
    store.exec({
      type: 'addWall',
      wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, height: 3 }),
    });
    store.exec({
      type: 'addFloor',
      floor: makeFloor({
        id: 'f1',
        typeId: 'ft_ceram',
        levelId: 'lv_0',
        boundary: [
          { x: 0, y: 0 },
          { x: 4, y: 0 },
          { x: 4, y: 3 },
          { x: 0, y: 3 },
        ],
      }),
    });
    const res = exportarProjetoParaGlb(store.project);
    const { json } = parsearGlb(res.bytes);
    expect(json.asset).toMatchObject({ version: '2.0', extras: { units: 'meters', upAxis: 'Y' } });
    expect(res.resumo.malhas).toBeGreaterThanOrEqual(2);
    expect(res.resumo.materiais).toBeGreaterThanOrEqual(1);
    expect(res.resumo.triangulos).toBeGreaterThan(0);
    expect(res.resumo.temCamera).toBe(true);
  });
});
