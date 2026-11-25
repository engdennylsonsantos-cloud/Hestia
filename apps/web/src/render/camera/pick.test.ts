/**
 * Picking por raio (W28-C3): câmera → direção, adaptador da `SceneSnapshot` e ponto do clique.
 * Valores literais calculados à mão.
 */

import { describe, expect, it } from 'vitest';
import type { SceneEntity, SceneSnapshot, Vec3 } from '@hestia/plugin-api';
import { criarPickDaCena, distanciaEntre, pontoSobClique, raioDaCamera } from './pick.ts';

const IDENTIDADE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function entidade(positions: number[], indices: number[], transform = IDENTIDADE, id = 'e1'): SceneEntity {
  return {
    id,
    kind: 'slab',
    transform,
    visible: true,
    mesh: {
      vertexCount: positions.length / 3,
      indexCount: indices.length,
      positions,
      indices,
      groups: [],
      hash: id,
    },
  };
}

function cena(...entities: SceneEntity[]): Pick<SceneSnapshot, 'entities'> {
  return { entities };
}

const TRIANGULO = entidade([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]);

describe('raioDaCamera', () => {
  const camera = {
    projection: 'perspective' as const,
    position: { x: 0, y: -10, z: 0 },
    target: { x: 0, y: 0, z: 0 },
    up: { x: 0, y: 0, z: 1 },
    fovY: Math.PI / 2,
    orthoHeight: 0,
  };

  it('centro olha para o alvo; borda direita a 45° com FOV vertical de 90° e aspecto 1', () => {
    const centro = raioDaCamera(camera, 0, 0, 1);
    expect(centro.origem).toEqual({ x: 0, y: -10, z: 0 });
    expect(centro.direcao).toEqual({ x: 0, y: 1, z: 0 });
    const direita = raioDaCamera(camera, 1, 0, 1);
    expect(direita.direcao.x).toBeCloseTo(0.70710678, 8);
    expect(direita.direcao.y).toBeCloseTo(0.70710678, 8);
    expect(direita.direcao.z).toBeCloseTo(0, 8);
  });
});

describe('criarPickDaCena', () => {
  it('o raio encontra o triângulo em z = 0 no ponto literal (0,25; 0,25; 0)', () => {
    const pick = criarPickDaCena(cena(TRIANGULO));
    const ponto = pick.pontoDoRaio({ x: 0.25, y: 0.25, z: 5 }, { x: 0, y: 0, z: -1 });
    expect(ponto).toEqual({ x: 0.25, y: 0.25, z: 0 });
  });

  it('escolhe a superfície mais próxima e devolve null fora do triângulo', () => {
    const alto = entidade([0, 0, 2, 2, 0, 2, 0, 2, 2], [0, 1, 2], IDENTIDADE, 'alto');
    const baixo = entidade([0, 0, 0, 2, 0, 0, 0, 2, 0], [0, 1, 2], IDENTIDADE, 'baixo');
    const pick = criarPickDaCena(cena(baixo, alto));
    expect(pick.pontoDoRaio({ x: 0.5, y: 0.5, z: 5 }, { x: 0, y: 0, z: -1 })?.z).toBe(2);
    expect(pick.pontoDoRaio({ x: 9, y: 9, z: 5 }, { x: 0, y: 0, z: -1 })).toBeNull();
  });

  it('respeita a transformação da entidade (translação em Z)', () => {
    const matriz = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 2, 1];
    const pick = criarPickDaCena(cena(entidade(TRIANGULO.mesh!.positions, TRIANGULO.mesh!.indices, matriz)));
    expect(pick.pontoDoRaio({ x: 0.25, y: 0.25, z: 5 }, { x: 0, y: 0, z: -1 })).toEqual({ x: 0.25, y: 0.25, z: 2 });
  });

  it('entidade invisível ou sem malha não entra no picking', () => {
    const invisivel = { ...TRIANGULO, visible: false };
    const semMalha = { ...TRIANGULO, id: 'vazio', mesh: null };
    const pick = criarPickDaCena(cena(invisivel, semMalha));
    expect(pick.pontoDoRaio({ x: 0.25, y: 0.25, z: 5 }, { x: 0, y: 0, z: -1 })).toBeNull();
  });
});

describe('pontoSobClique', () => {
  it('converte o pixel no centro do canvas para o ponto atingido', () => {
    const pick = criarPickDaCena(cena(TRIANGULO));
    const camera = {
      projection: 'perspective' as const,
      position: { x: 0.25, y: 0.25, z: 5 },
      target: { x: 0.25, y: 0.25, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      fovY: Math.PI / 2,
      orthoHeight: 0,
    };
    const ponto = pontoSobClique(pick, camera, 50, 50, { left: 0, top: 0, width: 100, height: 100 });
    expect(ponto).toEqual({ x: 0.25, y: 0.25, z: 0 });
  });

  it('clique fora do canvas não lança raio', () => {
    const pick = criarPickDaCena(cena(TRIANGULO));
    const camera = {
      projection: 'perspective' as const,
      position: { x: 0.25, y: 0.25, z: 5 },
      target: { x: 0.25, y: 0.25, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      fovY: Math.PI / 2,
      orthoHeight: 0,
    };
    expect(pontoSobClique(pick, camera, 150, 50, { left: 0, top: 0, width: 100, height: 100 })).toBeNull();
  });
});

describe('distância', () => {
  it('distância literal entre (0,0,0) e (3,4,0) é 5', () => {
    const a: Vec3 = { x: 0, y: 0, z: 0 };
    const b: Vec3 = { x: 3, y: 4, z: 0 };
    expect(distanciaEntre(a, b)).toBe(5);
  });
});
