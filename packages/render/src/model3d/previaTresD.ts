import * as THREE from 'three';
import type { Id } from '@hestia/model';
import { pickSuperficies3d, type Superficie3dHit } from './pick3d.ts';

/*
 * Camada visual leve para traçado 3D sob o cursor (M22):
 * desenha os segmentos da prévia (verde válido, vermelho inválido, azul tracejado para prumada/guia)
 * e um marcador 3D de snap sobre a cena, sem entrar no picking (`userData.semPick = true`).
 */

export interface SegmentoPrevia3DVisual {
  a: readonly [number, number, number];
  b: readonly [number, number, number];
  dashed?: boolean;
  invalid?: boolean;
  point?: readonly [number, number, number];
}

export interface Raio3DVisual {
  origem: [number, number, number];
  direcao: [number, number, number];
}

const COR_VALIDA = 0x16a34a;
const COR_INVALIDA = 0xdc2626;
const COR_GUIA = 0x0284c7;
const RENDER_ORDER_PREVIA = 42;
const CRUZ_TAMANHO_M = 0.06;

const tmpRc = new THREE.Raycaster();

/** Monta o raio 3D em coordenadas do mundo a partir da câmera e do ponto normalizado (-1..1). */
export function raioDaCamera3d(camera: THREE.Camera, ndc: { x: number; y: number }): Raio3DVisual {
  camera.updateMatrixWorld(true);
  tmpRc.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  return {
    origem: [tmpRc.ray.origin.x, tmpRc.ray.origin.y, tmpRc.ray.origin.z],
    direcao: [tmpRc.ray.direction.x, tmpRc.ray.direction.y, tmpRc.ray.direction.z],
  };
}

/** Superfícies 3D visíveis sob `ndc`, ordenadas da mais próxima à mais distante, pulando elementos rejeitados. */
export function coletarSuperficies3d(
  root: THREE.Object3D,
  camera: THREE.Camera,
  ndc: { x: number; y: number },
  normalizarId: (id: Id) => Id = (id) => id,
  aceitar?: (id: Id) => boolean,
): Superficie3dHit[] {
  return pickSuperficies3d(root, camera, ndc, normalizarId, aceitar);
}

function posicoesDeSegmentos(segs: readonly SegmentoPrevia3DVisual[]): number[] {
  const out: number[] = [];
  for (const s of segs) {
    out.push(s.a[0], s.a[1], s.a[2], s.b[0], s.b[1], s.b[2]);
  }
  return out;
}

function posicoesDeCruzes(pts: readonly (readonly [number, number, number])[]): number[] {
  const out: number[] = [];
  const d = CRUZ_TAMANHO_M;
  for (const [x, y, z] of pts) {
    out.push(x - d, y, z, x + d, y, z);
    out.push(x, y - d, z, x, y + d, z);
    out.push(x, y, z - d, x, y, z + d);
  }
  return out;
}

export class PreviaTresD {
  readonly grupo = new THREE.Group();
  private assinatura = '';
  private geos: THREE.BufferGeometry[] = [];
  private readonly matValida = new THREE.LineBasicMaterial({ color: COR_VALIDA, depthTest: false, depthWrite: false, toneMapped: false });
  private readonly matInvalida = new THREE.LineBasicMaterial({ color: COR_INVALIDA, depthTest: false, depthWrite: false, toneMapped: false });
  private readonly matTracejada = new THREE.LineDashedMaterial({
    color: COR_GUIA,
    dashSize: 0.08,
    gapSize: 0.04,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  constructor(raiz: THREE.Object3D) {
    this.grupo.userData = { ghost: true, semPick: true };
    this.grupo.renderOrder = RENDER_ORDER_PREVIA;
    raiz.add(this.grupo);
  }

  atualizar(segs: readonly SegmentoPrevia3DVisual[]): void {
    const chave = segs.map((s) => `${s.a.map((v) => v.toFixed(4)).join(',')}>${s.b.map((v) => v.toFixed(4)).join(',')}${s.dashed ? 'd' : ''}${s.invalid ? 'x' : ''}${s.point ? '@' + s.point.map((v) => v.toFixed(4)).join(',') : ''}`).join('|'); // units-ok: chave interna de cache
    if (chave === this.assinatura) return;
    this.assinatura = chave;
    this.limparMalhas();
    if (!segs.length) return;

    const solidos = segs.filter((s) => !s.invalid && !s.dashed);
    const tracejados = segs.filter((s) => !s.invalid && s.dashed);
    const invalidos = segs.filter((s) => s.invalid);
    const ptsValidos = segs.filter((s) => s.point && !s.invalid).map((s) => s.point!);
    const ptsInvalidos = segs.filter((s) => s.point && s.invalid).map((s) => s.point!);

    this.adicionarLinhas(posicoesDeSegmentos(solidos), this.matValida, false);
    this.adicionarLinhas(posicoesDeSegmentos(tracejados), this.matTracejada, true);
    this.adicionarLinhas(posicoesDeSegmentos(invalidos), this.matInvalida, false);
    this.adicionarLinhas(posicoesDeCruzes(ptsValidos), this.matValida, false);
    this.adicionarLinhas(posicoesDeCruzes(ptsInvalidos), this.matInvalida, false);
  }

  private adicionarLinhas(pos: number[], mat: THREE.Material, tracejado: boolean): void {
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geo, mat);
    if (tracejado) lines.computeLineDistances();
    lines.userData = { ghost: true, semPick: true };
    lines.renderOrder = RENDER_ORDER_PREVIA;
    this.grupo.add(lines);
    this.geos.push(geo);
  }

  private limparMalhas(): void {
    this.grupo.clear();
    for (const g of this.geos) g.dispose();
    this.geos = [];
  }

  destruir(): void {
    this.limparMalhas();
    this.grupo.removeFromParent();
    this.matValida.dispose();
    this.matInvalida.dispose();
    this.matTracejada.dispose();
  }
}
