/**
 * Picking por raio da câmera do render (W28-C3).
 *
 * O render desenha no sidecar, mas o host já tem a `SceneSnapshot` com posições/índices e a
 * transformação de cada entidade. Este adaptador faz o raycast na CPU sobre essa cópia: caixa
 * alinhada por entidade (descarte barato) e Möller–Trumbore no espaço local. A interface
 * `PickProvider` é mínima de propósito — a W28-C1 pode trocar a implementação por um BVH
 * (`packages/render/src/model3d/triBvh.ts`) sem tocar no `input.ts`; na mesclagem, mantenha a
 * assinatura `pontoDoRaio(origem, direcao, distanciaMax?)`.
 */

import type { SceneEntity, SceneSnapshot, Vec3 } from '@hestia/plugin-api';
import { normalizar, produtoEscalar, produtoVetorial, subtrair, vec3 } from './orbit.ts';

/** Provedor de picking: ponto do mundo atingido pelo raio, ou `null`. */
export interface PickProvider {
  pontoDoRaio(origem: Vec3, direcao: Vec3, distanciaMax?: number): Vec3 | null;
}

export interface RaioCamera {
  origem: Vec3;
  direcao: Vec3;
}

const IDENTIDADE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;

function aplicarMatriz(m: readonly number[], p: Vec3): Vec3 {
  return {
    x: m[0]! * p.x + m[4]! * p.y + m[8]! * p.z + m[12]!,
    y: m[1]! * p.x + m[5]! * p.y + m[9]! * p.z + m[13]!,
    z: m[2]! * p.x + m[6]! * p.y + m[10]! * p.z + m[14]!,
  };
}

function aplicarDirecao(m: readonly number[], d: Vec3): Vec3 {
  return {
    x: m[0]! * d.x + m[4]! * d.y + m[8]! * d.z,
    y: m[1]! * d.x + m[5]! * d.y + m[9]! * d.z,
    z: m[2]! * d.x + m[6]! * d.y + m[10]! * d.z,
  };
}

/** Inversa de uma matriz 4×4 em colunas (mesma convenção de `orbit.ts`); `null` se degenerada. */
export function inverterMatriz(m: readonly number[]): number[] | null {
  const a00 = m[0]!, a01 = m[1]!, a02 = m[2]!, a03 = m[3]!;
  const a10 = m[4]!, a11 = m[5]!, a12 = m[6]!, a13 = m[7]!;
  const a20 = m[8]!, a21 = m[9]!, a22 = m[10]!, a23 = m[11]!;
  const a30 = m[12]!, a31 = m[13]!, a32 = m[14]!, a33 = m[15]!;
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-18) return null;
  const inv = 1 / det;
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * inv,
    (a02 * b10 - a01 * b11 - a03 * b09) * inv,
    (a31 * b05 - a32 * b04 + a33 * b03) * inv,
    (a22 * b04 - a21 * b05 - a23 * b03) * inv,
    (a12 * b08 - a10 * b11 - a13 * b07) * inv,
    (a00 * b11 - a02 * b08 + a03 * b07) * inv,
    (a32 * b02 - a30 * b05 - a33 * b01) * inv,
    (a20 * b05 - a22 * b02 + a23 * b01) * inv,
    (a10 * b10 - a11 * b08 + a13 * b06) * inv,
    (a01 * b08 - a00 * b10 - a03 * b06) * inv,
    (a30 * b04 - a31 * b02 + a33 * b00) * inv,
    (a21 * b02 - a20 * b04 - a23 * b00) * inv,
    (a11 * b07 - a10 * b09 - a12 * b06) * inv,
    (a00 * b09 - a01 * b07 + a02 * b06) * inv,
    (a31 * b01 - a30 * b03 - a32 * b00) * inv,
    (a20 * b03 - a21 * b01 + a22 * b00) * inv,
  ];
}

/**
 * Raio da câmera para um ponto normalizado do canvas (`ndcX`/`ndcY` em [−1, 1], Y para cima).
 * Perspectiva: a base da câmera e `tan(fovY/2)`; ortográfica: origem deslocada na tela.
 */
export function raioDaCamera(
  camera: { position: Vec3; target: Vec3; up: Vec3; fovY: number; orthoHeight: number; projection: 'perspective' | 'orthographic' },
  ndcX: number,
  ndcY: number,
  aspecto = 16 / 9,
): RaioCamera {
  const frente = normalizar(subtrair(camera.target, camera.position), vec3(1, 0, 0));
  const direita = normalizar(produtoVetorial(frente, camera.up), vec3(0, 1, 0));
  const cima = normalizar(produtoVetorial(direita, frente), vec3(0, 0, 1));
  const tanY = Math.tan(Math.max(camera.fovY, 1e-4) / 2);
  const tanX = tanY * Math.max(aspecto, 0.1);
  const deslocamento = {
    x: direita.x * ndcX * tanX + cima.x * ndcY * tanY,
    y: direita.y * ndcX * tanX + cima.y * ndcY * tanY,
    z: direita.z * ndcX * tanX + cima.z * ndcY * tanY,
  };
  if (camera.projection === 'orthographic') {
    const altura = Math.max(camera.orthoHeight, 1e-4);
    const origem = {
      x: camera.position.x + deslocamento.x * altura + cima.x * (altura / 2),
      y: camera.position.y + deslocamento.y * altura + cima.y * (altura / 2),
      z: camera.position.z + deslocamento.z * altura + cima.z * (altura / 2),
    };
    return { origem, direcao: frente };
  }
  return { origem: { ...camera.position }, direcao: normalizar({ x: frente.x + deslocamento.x, y: frente.y + deslocamento.y, z: frente.z + deslocamento.z }) };
}

interface EntradaPick {
  matriz: readonly number[];
  inversa: readonly number[];
  posicoes: readonly number[];
  indices: readonly number[];
  min: Vec3;
  max: Vec3;
}

function caixaLocal(posicoes: readonly number[]): { min: Vec3; max: Vec3 } | null {
  if (posicoes.length < 3) return null;
  const min = { x: Number.POSITIVE_INFINITY, y: Number.POSITIVE_INFINITY, z: Number.POSITIVE_INFINITY };
  const max = { x: Number.NEGATIVE_INFINITY, y: Number.NEGATIVE_INFINITY, z: Number.NEGATIVE_INFINITY };
  for (let i = 0; i + 2 < posicoes.length; i += 3) {
    const x = posicoes[i]!;
    const y = posicoes[i + 1]!;
    const z = posicoes[i + 2]!;
    if (x < min.x) min.x = x;
    if (y < min.y) min.y = y;
    if (z < min.z) min.z = z;
    if (x > max.x) max.x = x;
    if (y > max.y) max.y = y;
    if (z > max.z) max.z = z;
  }
  return Number.isFinite(min.x) ? { min, max } : null;
}

function raioAtingeCaixa(o: Vec3, d: Vec3, min: Vec3, max: Vec3, limite: number): boolean {
  let tmin = 0;
  let tmax = limite;
  const eixos: ReadonlyArray<readonly [number, number, number]> = [
    [o.x, d.x, 0],
    [o.y, d.y, 1],
    [o.z, d.z, 2],
  ];
  for (const [origem, direcao, eixo] of eixos) {
    const lo = eixo === 0 ? min.x : eixo === 1 ? min.y : min.z;
    const hi = eixo === 0 ? max.x : eixo === 1 ? max.y : max.z;
    if (direcao === 0) {
      if (origem < lo || origem > hi) return false;
      continue;
    }
    const inv = 1 / direcao;
    let t1 = (lo - origem) * inv;
    let t2 = (hi - origem) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  return true;
}

function atingirTriangulo(
  posicoes: readonly number[],
  indices: readonly number[],
  face: number,
  o: Vec3,
  d: Vec3,
): number | null {
  const ia = indices[face * 3]! * 3;
  const ib = indices[face * 3 + 1]! * 3;
  const ic = indices[face * 3 + 2]! * 3;
  const ax = posicoes[ia]!, ay = posicoes[ia + 1]!, az = posicoes[ia + 2]!;
  const e1x = posicoes[ib]! - ax, e1y = posicoes[ib + 1]! - ay, e1z = posicoes[ib + 2]! - az;
  const e2x = posicoes[ic]! - ax, e2y = posicoes[ic + 1]! - ay, e2z = posicoes[ic + 2]! - az;
  const px = d.y * e2z - d.z * e2y;
  const py = d.z * e2x - d.x * e2z;
  const pz = d.x * e2y - d.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det === 0) return null;
  const inv = 1 / det;
  const tx = o.x - ax, ty = o.y - ay, tz = o.z - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return null;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
  if (v < 0 || u + v > 1) return null;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t >= 0 ? t : null;
}

/** Adaptador simples: entidades visíveis da `SceneSnapshot`, uma vez por snapshot. */
export function criarPickDaCena(cena: Pick<SceneSnapshot, 'entities'>): PickProvider {
  const entradas: EntradaPick[] = [];
  for (const entidade of cena.entities as readonly SceneEntity[]) {
    const malha = entidade.mesh;
    if (!entidade.visible || !malha || malha.shared || malha.positions.length < 9 || malha.indices.length < 3) continue;
    const matriz = entidade.transform.length === 16 ? entidade.transform : IDENTIDADE;
    const inversa = inverterMatriz(matriz);
    const caixa = caixaLocal(malha.positions);
    if (!inversa || !caixa) continue;
    entradas.push({ matriz, inversa, posicoes: malha.positions, indices: malha.indices, min: caixa.min, max: caixa.max });
  }
  return {
    pontoDoRaio(origem, direcao, distanciaMax = Number.POSITIVE_INFINITY): Vec3 | null {
      const dirMundo = normalizar(direcao, vec3(0, 0, -1));
      let melhor: Vec3 | null = null;
      let melhorDistancia = distanciaMax;
      for (const entrada of entradas) {
        const oLocal = aplicarMatriz(entrada.inversa, origem);
        const dLocal = aplicarDirecao(entrada.inversa, dirMundo);
        const tamanho = Math.hypot(dLocal.x, dLocal.y, dLocal.z);
        if (tamanho < 1e-12) continue;
        const dl = { x: dLocal.x / tamanho, y: dLocal.y / tamanho, z: dLocal.z / tamanho };
        if (!raioAtingeCaixa(oLocal, dl, entrada.min, entrada.max, Number.POSITIVE_INFINITY)) continue;
        let melhorLocal: number | null = null;
        for (let face = 0; face * 3 + 2 < entrada.indices.length; face += 1) {
          const t = atingirTriangulo(entrada.posicoes, entrada.indices, face, oLocal, dl);
          if (t !== null && (melhorLocal === null || t < melhorLocal)) melhorLocal = t;
        }
        if (melhorLocal === null) continue;
        const pontoLocal = { x: oLocal.x + dl.x * melhorLocal, y: oLocal.y + dl.y * melhorLocal, z: oLocal.z + dl.z * melhorLocal };
        const pontoMundo = aplicarMatriz(entrada.matriz, pontoLocal);
        const distancia = Math.hypot(pontoMundo.x - origem.x, pontoMundo.y - origem.y, pontoMundo.z - origem.z);
        if (distancia <= melhorDistancia) {
          melhorDistancia = distancia;
          melhor = pontoMundo;
        }
      }
      return melhor;
    },
  };
}

/** Ponto do clique: converte o pixel do canvas em NDC e lança o raio da câmera. */
export function pontoSobClique(
  pick: PickProvider,
  camera: Parameters<typeof raioDaCamera>[0],
  clientX: number,
  clientY: number,
  retangulo: { left: number; top: number; width: number; height: number },
): Vec3 | null {
  if (retangulo.width <= 0 || retangulo.height <= 0) return null;
  const ndcX = ((clientX - retangulo.left) / retangulo.width) * 2 - 1;
  const ndcY = 1 - ((clientY - retangulo.top) / retangulo.height) * 2;
  if (ndcX < -1 || ndcX > 1 || ndcY < -1 || ndcY > 1) return null;
  const raio = raioDaCamera(camera, ndcX, ndcY, retangulo.width / retangulo.height);
  return pick.pontoDoRaio(raio.origem, raio.direcao);
}

/** Distância de um ponto a uma origem (usada nos testes e no HUD de depuração). */
export const distanciaEntre = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Produto escalar reexportado para testes de direção do raio. */
export const alinhamento = produtoEscalar;
