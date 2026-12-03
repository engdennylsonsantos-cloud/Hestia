#!/usr/bin/env node
// Valida o fluxo completo "cena JSON -> glTF (.glb) -> Blender Cycles headless" comparando
// com as imagens de referencia da bancada Blender (`blender.png` e `hestia.png`).
//
// Uso:
//   node scripts/render-blender/comparar_glb_bancada.mjs \
//     --blender <caminho-do-blender> \
//     --scene tests/render/blender-bench/scenes/04-sol-cubo-ao.json \
//     --ref-dir <dir-com-blender.png-e-hestia.png> \
//     --out /tmp/hestia-glb-bench

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportarCenaParaGlb } from '../../apps/web/src/render/blender/glbCore.ts';
import { decodePng, encodePng } from '../render-compare/png.mjs';
import { avaliarParImagens } from './compare_lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');

function flag(args, nome, padrao = '') {
  const idx = args.indexOf(nome);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : padrao;
}

/** Matriz column-major 4x4: T(pos) * Rz(rz) * Ry(ry) * Rx(rx) * S(scale). */
function matrizTRS(pos = [0, 0, 0], rotDeg = [0, 0, 0], scale = [1, 1, 1]) {
  const [rx, ry, rz] = rotDeg.map((d) => (d * Math.PI) / 180);
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  // R = Rz * Ry * Rx
  const r00 = cz * cy;
  const r01 = cz * sy * sx - sz * cx;
  const r02 = cz * sy * cx + sz * sx;
  const r10 = sz * cy;
  const r11 = sz * sy * sx + cz * cx;
  const r12 = sz * sy * cx - cz * sx;
  const r20 = -sy;
  const r21 = cy * sx;
  const r22 = cy * cx;

  const [sxv, syv, szv] = scale;
  return [
    r00 * sxv, r10 * sxv, r20 * sxv, 0,
    r01 * syv, r11 * syv, r21 * syv, 0,
    r02 * szv, r12 * szv, r22 * szv, 0,
    pos[0],    pos[1],    pos[2],    1,
  ];
}

function meshPlane() {
  return {
    positions: new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}

function meshBox() {
  const faces = [
    // +Z
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    // -Z
    { n: [0, 0, -1], v: [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    // -Y
    { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    // +Y
    { n: [0, 1, 0], v: [[0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    // -X
    { n: [-1, 0, 0], v: [[-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    // +X
    { n: [1, 0, 0], v: [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  ];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let base = 0;
  for (const f of faces) {
    for (let i = 0; i < 4; i += 1) {
      positions.push(...f.v[i]);
      normals.push(...f.n);
      uvs.push(...f.uv[i]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  };
}

function meshCylinder(segments = 32) {
  const segs = Math.max(8, Math.round(segments));
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  // Lateral suave
  const sideStart = 0;
  for (let i = 0; i <= segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const x = 0.5 * cx;
    const y = 0.5 * cy;
    const u = i / segs;
    positions.push(x, y, -0.5, x, y, 0.5);
    normals.push(cx, cy, 0, cx, cy, 0);
    uvs.push(u, 0, u, 1);
  }
  for (let i = 0; i < segs; i += 1) {
    const i0 = sideStart + i * 2;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    const i3 = i0 + 3;
    indices.push(i0, i2, i3, i0, i3, i1);
  }

  // Tampas planas (+Z e -Z)
  for (const top of [true, false]) {
    const z = top ? 0.5 : -0.5;
    const nz = top ? 1 : -1;
    const centerIdx = positions.length / 3;
    positions.push(0, 0, z);
    normals.push(0, 0, nz);
    uvs.push(0.5, 0.5);
    const ringStart = positions.length / 3;
    for (let i = 0; i < segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      positions.push(0.5 * cx, 0.5 * cy, z);
      normals.push(0, 0, nz);
      uvs.push(0.5 + 0.5 * cx, 0.5 + 0.5 * cy);
    }
    for (let i = 0; i < segs; i += 1) {
      const curr = ringStart + i;
      const next = ringStart + ((i + 1) % segs);
      if (top) indices.push(centerIdx, curr, next);
      else indices.push(centerIdx, next, curr);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  };
}

function buildPrimitiveMesh(prim) {
  if (prim.kind === 'plane') return meshPlane();
  if (prim.kind === 'box') return meshBox();
  if (prim.kind === 'cylinder') return meshCylinder(prim.segments ?? 32);
  throw new Error(`Primitiva nao suportada no comparador: ${prim.kind}`);
}

function sceneJsonParaConteudo(spec) {
  const materials = (spec.materials ?? []).map((m) => ({
    id: m.id,
    name: m.id,
    color: m.color ?? '#cccccc',
    roughness: Number(m.roughness ?? 0.5),
    metallic: Number(m.metallic ?? 0.0),
    opacity: Number(m.opacity ?? 1.0),
    ior: Number(m.ior ?? 1.5),
    emissive: m.emissive ?? '#000000',
    emissiveIntensity: Number(m.emissiveIntensity ?? 0.0),
    alphaMode: 'opaque',
    doubleSided: false,
    textures: [],
  }));

  const entities = (spec.primitives ?? []).map((prim) => {
    const geom = buildPrimitiveMesh(prim);
    const triCount = geom.indices.length / 3;
    return {
      id: prim.id,
      kind: 'bench',
      name: prim.id,
      visible: true,
      transform: matrizTRS(prim.position, prim.rotationDeg ?? [0, 0, 0], prim.scale ?? [1, 1, 1]),
      mesh: {
        hash: `bench:${prim.id}`,
        positions: geom.positions,
        normals: geom.normals,
        uvs: geom.uvs,
        indices: geom.indices,
        groups: [{ start: 0, count: geom.indices.length, materialId: prim.materialId }],
        shared: false,
      },
      bounds: { min: [-1, -1, -1], max: [1, 1, 1] },
      triCount,
    };
  });

  const c = spec.camera;
  const camera = {
    projection: 'perspective',
    position: { x: c.position[0], y: c.position[1], z: c.position[2] },
    target: { x: c.target[0], y: c.target[1], z: c.target[2] },
    up: { x: c.up?.[0] ?? 0, y: c.up?.[1] ?? 0, z: c.up?.[2] ?? 1 },
    fovY: ((c.fovYDeg ?? 45) * Math.PI) / 180,
    near: c.near ?? 0.05,
    far: c.far ?? 150,
    orthoHeight: 10,
  };

  return {
    content: {
      schemaVersion: 1,
      projectId: `bench:${spec.id}`,
      revision: 1,
      materials,
      textures: [],
      entities,
      lights: [],
      unsupportedLights: 0,
      camera,
    },
    camera,
  };
}

function main() {
  const args = process.argv.slice(2);
  const blenderBin = flag(args, '--blender');
  if (!blenderBin) {
    console.error('Uso: comparar_glb_bancada.mjs --blender <bin> [--scene <json>] [--ref-dir <dir>] [--out <dir>] [--samples <n>]');
    process.exit(2);
  }
  const scenePath = path.resolve(ROOT, flag(args, '--scene', 'tests/render/blender-bench/scenes/04-sol-cubo-ao.json'));
  const refDirRaw = flag(args, '--ref-dir');
  const refDir = refDirRaw ? path.resolve(refDirRaw) : '';
  const outDir = path.resolve(flag(args, '--out', '/tmp/hestia-glb-bench'));
  const samplesArg = flag(args, '--samples');

  const spec = JSON.parse(fs.readFileSync(scenePath, 'utf8'));
  const { content, camera } = sceneJsonParaConteudo(spec);
  const glb = exportarCenaParaGlb(content, { camera });

  fs.mkdirSync(outDir, { recursive: true });
  const glbPath = path.join(outDir, 'scene.glb');
  const outPng = path.join(outDir, 'glb_cycles.png');
  fs.writeFileSync(glbPath, glb.bytes);

  const width = Number(spec.render.width);
  const height = Number(spec.render.height);
  const samples = samplesArg ? Number(samplesArg) : Number(spec.render.samplesCycles);
  const sky = spec.sky ?? { mode: 'physical' };
  const sun = sky.sun ?? { direction: [0.68, -0.45, 0.575], illuminanceLux: 90000, angularDiameterDeg: 0.533 };

  const scriptPy = path.join(HERE, 'render_glb_cycles.py');
  const cliArgs = [
    '-b',
    '--factory-startup',
    '-P',
    scriptPy,
    '--',
    '--glb',
    glbPath,
    '--out',
    outPng,
    '--width',
    String(width),
    '--height',
    String(height),
    '--samples',
    String(samples),
    '--format',
    'PNG',
    '--sky-mode',
    String(sky.mode ?? 'physical'),
    '--sun-dir',
    (sun.direction ?? [0.68, -0.45, 0.575]).join(','),
    '--sun-lux',
    String(sun.illuminanceLux ?? 90000),
    '--sun-angle-deg',
    String(sun.angularDiameterDeg ?? 0.533),
    '--exposure-ev',
    String(spec.camera?.exposureEv ?? 0),
    '--tonemapping',
    String(spec.render?.tonemapping ?? 'agx'),
    '--device',
    'CPU',
    '--denoise',
    '1',
  ];

  const stdout = execFileSync(blenderBin, cliArgs, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const progressEvents = stdout
    .split(/\r?\n/)
    .filter((l) => l.startsWith('HESTIA_BLENDER_PROGRESS '))
    .map((l) => JSON.parse(l.slice('HESTIA_BLENDER_PROGRESS '.length)));

  const doneEvt = progressEvents.find((e) => e.phase === 'done');
  if (!doneEvt || !fs.existsSync(outPng)) {
    throw new Error(`Render Blender nao concluiu corretamente (done=${Boolean(doneEvt)}, png=${fs.existsSync(outPng)})`);
  }

  const glbImg = decodePng(fs.readFileSync(outPng));
  const relatorio = {
    sceneId: spec.id,
    glbBytes: glb.bytes.byteLength,
    glbResumo: glb.resumo,
    width: glbImg.width,
    height: glbImg.height,
    samples,
    progressEventsCount: progressEvents.length,
    doneElapsedMs: doneEvt.elapsedMs ?? null,
    comparacoes: {},
  };

  if (refDir) {
    const refBlenderPath = path.join(refDir, 'blender.png');
    const refHestiaPath = path.join(refDir, 'hestia.png');
    if (fs.existsSync(refBlenderPath)) {
      const refBlenderImg = decodePng(fs.readFileSync(refBlenderPath));
      const cmpB = avaliarParImagens({
        id: `${spec.id}-glb-vs-blender`,
        name: `${spec.name} (glb vs bancada blender)`,
        aspect: spec.aspect,
        hestiaImg: glbImg,
        blenderImg: refBlenderImg,
        metaHestia: { elapsedMs: doneEvt.elapsedMs ?? 0 },
        metaBlender: {},
      });
      fs.writeFileSync(path.join(outDir, 'diff_glb_vs_blender.png'), encodePng(cmpB.heatmapImg));
      relatorio.comparacoes.glbVsBlenderRef = {
        ssim: Number(cmpB.ssim.toFixed(4)),
        deltaEMean: Number(cmpB.deltaE.mean.toFixed(3)),
        deltaEP95: Number(cmpB.deltaE.p95.toFixed(3)),
        lumMeanDiff: Number(cmpB.lumDiff.meanDiff.toFixed(4)),
        lumBias: Number(cmpB.lumDiff.bias.toFixed(4)),
        nota: Number(cmpB.nota.toFixed(2)),
      };
    }
    if (fs.existsSync(refHestiaPath)) {
      const refHestiaImg = decodePng(fs.readFileSync(refHestiaPath));
      const cmpH = avaliarParImagens({
        id: `${spec.id}-hestia-vs-glb`,
        name: `${spec.name} (hestia vs glb_cycles)`,
        aspect: spec.aspect,
        hestiaImg: refHestiaImg,
        blenderImg: glbImg,
        metaHestia: {},
        metaBlender: { elapsedMs: doneEvt.elapsedMs ?? 0 },
      });
      fs.writeFileSync(path.join(outDir, 'diff_hestia_vs_glb.png'), encodePng(cmpH.heatmapImg));
      relatorio.comparacoes.hestiaVsGlbCycles = {
        ssim: Number(cmpH.ssim.toFixed(4)),
        deltaEMean: Number(cmpH.deltaE.mean.toFixed(3)),
        deltaEP95: Number(cmpH.deltaE.p95.toFixed(3)),
        lumMeanDiff: Number(cmpH.lumDiff.meanDiff.toFixed(4)),
        lumBias: Number(cmpH.lumDiff.bias.toFixed(4)),
        nota: Number(cmpH.nota.toFixed(2)),
      };
    }
  }

  fs.writeFileSync(path.join(outDir, 'comparacao_glb.json'), JSON.stringify(relatorio, null, 2));
  console.log(JSON.stringify(relatorio, null, 2));
}

main();
