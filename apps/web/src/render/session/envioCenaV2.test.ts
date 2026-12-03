import { describe, expect, it } from 'vitest';
import {
  IDENTITY_MATRIX,
  type SceneCamera,
  type SceneEntity,
  type SceneLight,
  type SceneMaterial,
  type SceneMesh,
  type SceneSnapshot,
  type SceneTexture,
} from '@hestia/plugin-api';

import { codificarEnvioCena, decidirEnvioCena, diffCenaV2 } from './envioCenaBinario.ts';

const CAMERA: SceneCamera = {
  projection: 'perspective',
  target: { x: 0, y: 0, z: 0 },
  position: { x: 0, y: -8, z: 4 },
  up: { x: 0, y: 0, z: 1 },
  fovY: 0.7,
  orthoHeight: 4,
  near: 0.1,
  far: 1000,
};

function entidade(id: string, x = 0): SceneEntity {
  const transform = [...IDENTITY_MATRIX];
  transform[12] = x;
  return { id, kind: 'wall', transform, mesh: null, visible: true };
}

function material(id: string, color: string): SceneMaterial {
  return { id, name: id, color, gloss: 0.5, opacity: 1 };
}

const hashDe = (char: string): string => `blake3:${char.repeat(64)}`;

function malha(char: string): SceneMesh {
  return {
    hash: hashDe(char),
    vertexCount: 3,
    indexCount: 3,
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    indices: [0, 1, 2],
    groups: [{ start: 0, count: 3, materialId: null }],
  };
}

function textura(id: string, hash: string): SceneTexture {
  return { id, mime: 'image/png', hash, uri: `${id}.png` };
}

function luz(id: string, intensity: number): SceneLight {
  return { id, kind: 'point', position: { x: 1, y: 2, z: 3 }, color: '#fff5e4', intensity, unit: 'cd', castShadow: false };
}

function cena(
  revision: number,
  conteudo: Partial<Pick<SceneSnapshot, 'entities' | 'materials' | 'textures' | 'lights'>> = {},
): SceneSnapshot {
  return {
    projectId: 'p-v2',
    projectName: 'Delta v2',
    revision,
    units: { length: 'm', angle: 'rad' },
    axes: { up: 'z', handedness: 'right', east: 'x', north: 'y' },
    entities: conteudo.entities ?? [],
    materials: conteudo.materials ?? [],
    textures: conteudo.textures ?? [],
    lights: conteudo.lights ?? [],
    camera: CAMERA,
    overrides: {},
  };
}

describe('scene.delta v2 (diff por id + hash de conteúdo)', () => {
  it('gera upserts só dos elementos novos/alterados e removes dos ids que sumiram', () => {
    const anterior = cena(1, {
      entities: [entidade('e1'), entidade('e2'), entidade('e4')],
      materials: [material('m1', '#ffffff'), material('m2', '#000000')],
      textures: [textura('t1', 'sha256:' + 'a'.repeat(64))],
      lights: [luz('l1', 10)],
    });
    const cenaNova = cena(2, {
      entities: [entidade('e1', 5), entidade('e2'), entidade('e3')],
      materials: [material('m1', '#ff0000'), material('m2', '#000000'), material('m3', '#0000ff')],
      textures: [textura('t1', 'sha256:' + 'a'.repeat(64))],
      lights: [luz('l1', 25)],
    });

    const delta = diffCenaV2(anterior, cenaNova);
    expect(delta.sceneRevision).toBe(2);
    expect(delta.upserts.map((e) => e.id)).toEqual(['e1', 'e3', 'l1', 'm1', 'm3']);
    expect(delta.removes).toEqual(['e4']);
    // Conteúdo igual não entra no delta (e2, m2 e t1 ficam de fora).
    expect(delta.upserts.some((e) => e.id === 'e2' || e.id === 'm2' || e.id === 't1')).toBe(false);
  });

  it('primeira vez (sem cena anterior) cai para snapshot completo', () => {
    const decisao = decidirEnvioCena(null, cena(1, { entities: [entidade('e1')] }));
    expect(decisao.modo).toBe('snapshot');
  });

  it('mais de 50% dos elementos mudou: snapshot em vez de delta', () => {
    const anterior = cena(1, { entities: [entidade('e1'), entidade('e2')] });
    const cenaNova = cena(2, { entities: [entidade('e3'), entidade('e4')] });
    expect(decidirEnvioCena(anterior, cenaNova).modo).toBe('snapshot');
  });

  it('sem nenhuma mudança de conteúdo não envia nada (noop)', () => {
    const anterior = cena(1, { entities: [entidade('e1')], materials: [material('m1', '#ffffff')] });
    const cenaNova = cena(2, { entities: [entidade('e1')], materials: [material('m1', '#ffffff')] });
    expect(decidirEnvioCena(anterior, cenaNova)).toEqual({ modo: 'noop' });
  });

  it('mudança pequena vira delta v2 com a revisão do fio (anterior + 1)', () => {
    const antes = Array.from({ length: 10 }, (_, i) => entidade(`e${i}`));
    const depois = antes.map((e) => (e.id === 'e0' ? entidade('e0', 7) : e));
    const decisao = decidirEnvioCena(cena(1, { entities: antes }), cena(9, { entities: depois }));
    expect(decisao.modo).toBe('deltaV2');
    if (decisao.modo !== 'deltaV2') return;
    expect(decisao.delta.sceneRevision).toBe(2);
    expect(decisao.delta.upserts.map((e) => e.id)).toEqual(['e0']);
    expect(decisao.delta.removes).toEqual([]);
  });

  it('empacota upserts de entidade em HSR1 e reaproveita malha já conhecida', () => {
    const comMalha = (id: string, char: string, x = 0): SceneEntity => ({ ...entidade(id, x), mesh: malha(char) });
    const anterior = cena(1, {
      entities: [comMalha('e1', 'a'), entidade('e2'), entidade('e3'), entidade('e4')],
    });
    const cenaNova = cena(2, {
      entities: [comMalha('e1', 'a', 5), entidade('e2'), entidade('e3'), comMalha('e4', 'b')],
    });
    const decisao = decidirEnvioCena(anterior, cenaNova);
    expect(decisao.modo).toBe('deltaV2');
    if (decisao.modo !== 'deltaV2') return;

    const pacote = codificarEnvioCena(decisao, true, new Set([hashDe('a')]));
    expect(pacote.fallbackJson).toBe(false);
    expect(pacote.frames.length).toBeGreaterThan(0);
    expect(pacote.packedHashes).toEqual([hashDe('b')]);
    expect(pacote.mensagem.t).toBe('scene.delta');
    expect(pacote.mensagem.sceneRevision).toBe(2);
    const upserts = pacote.mensagem.upserts as SceneEntity[];
    expect(upserts.map((e) => e.id)).toEqual(['e1', 'e4']);
    // e1 referencia malha já residente (vira `shared`, sem reenvio); e4 leva a malha nova em binário.
    expect(upserts[0]!.mesh).toMatchObject({ hash: hashDe('a'), shared: true });
    expect(upserts[1]!.mesh?.binary).toBeDefined();
    expect((pacote.mensagem.blobs as unknown[]).length).toBe(1);
  });
});
