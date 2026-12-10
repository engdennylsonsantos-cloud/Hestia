import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FAMILIA_ARMARIO, createEmptyProject, type Component, type Corpo, type Familia, type Project } from '@hestia/model';
import { buildComponentSolids } from './componentSolids.ts';
import { pickElement } from './pick3d.ts';

/*
 * Picking 3D das peças MEP (relato do dono): tubos finos, caixas, tomadas e detectores eram difíceis de clicar. A
 * tolerância mínima de 6 px é em TELA; os números dos testes são literais (4 px de desvio, 10 m de distância, 20 px fora).
 */

/** Tubo DN20 (diâmetro 20 mm) com 1 m no eixo Z, como os corpos dos componentes. */
const tuboDn20 = (): Corpo => ({
  id: 'tubo',
  nome: 'Tubo DN20',
  papel: 'tubo',
  forma: { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: '20' }, comprimento: '1000' },
  quadro: { origem: ['0', '0', '0'] },
});

function projetoComTubo(): { p: Project; levelId: string } {
  const p = createEmptyProject('t');
  const familia: Familia = { ...structuredClone(FAMILIA_ARMARIO), id: 'tubo-dn20', disciplina: 'hidrossanitario', pecas: [], corpos: [tuboDn20()] };
  p.componentFamilies = { [familia.id]: familia };
  const levelId = p.levels[0]!.id;
  const comp: Component = {
    id: 'tubo1', kind: 'component', familyId: familia.id, typeId: null, levelId, order: 1, x: 0, y: 0, z: 0, rotation: 0, mirrored: false, mark: 'tubo1',
  };
  p.elements[comp.id] = comp;
  return { p, levelId };
}

/** Cena como a do modelo: lote com `ranges` por elemento e a categoria da disciplina. */
function cenaDosComponentes(p: Project, levelId: string): THREE.Scene {
  const scene = new THREE.Scene();
  for (const lote of buildComponentSolids(p, levelId)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(lote.positions), 3));
    if (lote.normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from(lote.normals), 3));
    g.setIndex(Array.from(lote.indices));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.userData = { kind: lote.category, ranges: lote.ids };
    scene.add(m);
  }
  return scene;
}

const LARGURA = 800;
const ALTURA = 600;

/** Câmera de lado a 10 m, olhando de −y para +y, à altura do meio do tubo. */
function cameraLado10m(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(40, LARGURA / ALTURA, 0.1, 500);
  cam.position.set(0, -10, 0.5);
  cam.up.set(0, 0, 1);
  cam.lookAt(0, 0, 0.5);
  cam.updateMatrixWorld();
  return cam;
}

const ndcDe = (cam: THREE.Camera, x: number, y: number, z: number): { x: number; y: number } => {
  const v = new THREE.Vector3(x, y, z).project(cam);
  return { x: v.x, y: v.y };
};

/** Desloca o clique em pixels de tela (x positivo = direita). */
const deslocarPx = (ndc: { x: number; y: number }, dx: number, dy = 0): { x: number; y: number } => ({
  x: ndc.x + (dx * 2) / LARGURA,
  y: ndc.y + (dy * 2) / ALTURA,
});

const OPCOES = { viewportWidth: LARGURA, viewportHeight: ALTURA };

describe('pickElement: tolerância em pixels das peças MEP', () => {
  it('tubo DN20 a 10 m é selecionável clicando a 4 px dele', () => {
    const { p, levelId } = projetoComTubo();
    const scene = cenaDosComponentes(p, levelId);
    const cam = cameraLado10m();
    const centro = ndcDe(cam, 0, 0, 0.5);

    // Sanidade: o centro do tubo é MEP (categoria hidrossanitária vinda da disciplina da família).
    expect(pickElement(scene, cam, centro, OPCOES)?.id).toBe('tubo1');
    // 4 px ao lado: o raio exato passa fora do diâmetro de 20 mm, mas entra na tolerância de 6 px.
    expect(pickElement(scene, cam, deslocarPx(centro, 4), OPCOES)?.id).toBe('tubo1');
  });

  it('a 20 px o tubo não é mais selecionado: a tolerância não vira clique à distância', () => {
    const { p, levelId } = projetoComTubo();
    const scene = cenaDosComponentes(p, levelId);
    const cam = cameraLado10m();
    const centro = ndcDe(cam, 0, 0, 0.5);
    expect(pickElement(scene, cam, deslocarPx(centro, 20), OPCOES)).toBeNull();
  });
});

/** Malha de caixa com faixas de elementos (uma faixa = a malha inteira). */
function caixa(id: string, kind: 'wall' | 'electricalFixture', size: [number, number, number], pos: [number, number, number]): THREE.Mesh {
  const g = new THREE.BoxGeometry(...size);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.position.set(...pos);
  const count = g.getIndex()!.count;
  m.userData = { kind, ranges: [{ id, start: 0, count }] };
  m.updateMatrixWorld(true);
  return m;
}

describe('pickElement: peça MEP na face da parede ganha da parede', () => {
  it('tomada embutida 5 mm atrás da face ainda é o alvo do clique', () => {
    const scene = new THREE.Scene();
    // Parede de 20 cm de espessura no plano YZ; a face voltada para a câmera fica em y = −0,10.
    scene.add(caixa('parede', 'wall', [4, 0.2, 2.8], [0, 0, 1.4]));
    // Tomada de 80 × 50 × 80 mm centrada em y = −0,07: a face dela fica em y = −0,095, 5 mm ATRÁS da parede.
    scene.add(caixa('tomada', 'electricalFixture', [0.08, 0.05, 0.08], [0, -0.07, 1.3]));

    const cam = new THREE.PerspectiveCamera(40, LARGURA / ALTURA, 0.1, 100);
    cam.position.set(0, -5, 1.3);
    cam.up.set(0, 0, 1);
    cam.lookAt(0, 0, 1.3);
    cam.updateMatrixWorld();

    // O raio exato acerta a parede (a tomada está 5 mm atrás); a peça MEP ganha pela folga de embutimento.
    const hit = pickElement(scene, cam, { x: 0, y: 0 }, OPCOES);
    expect(hit?.id).toBe('tomada');
    expect(hit?.kind).toBe('electricalFixture');
  });

  it('no caminho da GPU, o pixel da parede também cede para a tomada embutida', () => {
    const scene = new THREE.Scene();
    scene.add(caixa('parede', 'wall', [4, 0.2, 2.8], [0, 0, 1.4]));
    scene.add(caixa('tomada', 'electricalFixture', [0.08, 0.05, 0.08], [0, -0.07, 1.3]));

    const cam = new THREE.PerspectiveCamera(40, LARGURA / ALTURA, 0.1, 100);
    cam.position.set(0, -5, 1.3);
    cam.up.set(0, 0, 1);
    cam.lookAt(0, 0, 1.3);
    cam.updateMatrixWorld();

    // A GPU respondeu a parede no pixel; o raio grosso das peças MEP ainda roda e prioriza a tomada.
    const gpu = {
      ler: () => ({ id: 'parede', kind: 'wall' as const, point: { x: 0, y: -0.1, z: 1.3 } }),
      pedir: () => undefined,
    };
    expect(pickElement(scene, cam, { x: 0, y: 0 }, gpu, OPCOES)?.id).toBe('tomada');
  });

  it('tomada muito atrás da parede (10 cm) não rouba o clique da parede', () => {
    const scene = new THREE.Scene();
    scene.add(caixa('parede', 'wall', [4, 0.2, 2.8], [0, 0, 1.4]));
    scene.add(caixa('tomada', 'electricalFixture', [0.08, 0.05, 0.08], [0, 0.0, 1.3]));

    const cam = new THREE.PerspectiveCamera(40, LARGURA / ALTURA, 0.1, 100);
    cam.position.set(0, -5, 1.3);
    cam.up.set(0, 0, 1);
    cam.lookAt(0, 0, 1.3);
    cam.updateMatrixWorld();

    expect(pickElement(scene, cam, { x: 0, y: 0 }, OPCOES)?.id).toBe('parede');
  });
});
