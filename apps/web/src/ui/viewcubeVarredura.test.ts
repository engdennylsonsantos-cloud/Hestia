import { describe, expect, it } from 'vitest';
import { cameraBasis } from '@hestia/render';
import {
  CUBE_FACES,
  CUBE_HALF_PX,
  CUBE_PERSPECTIVE_PX,
  FACE_BLEED_PX,
  FACE_NORMAL_WORLD,
  cellCenter,
  cellSign,
  faceMatrix,
  faceScreenQuad,
  faceStacking,
  projectCubePoint,
  visibleFaces,
  zoneAtPoint,
  zoneId,
  type Face,
} from './viewcube.ts';

/**
 * Varredura do ViewCube: azimute 0–345° de 15 em 15 e elevação −80…+80° de 20 em 20, nas duas projeções. As referências
 * (olho a 160 px, palco de 132 px, face de 64 px) são literais e a conta do olho é refeita aqui, independente do código.
 */

const DEG = Math.PI / 180;
const HALF = CUBE_HALF_PX;
const STAGE_HALF = 66; // palco de 132 px
const EYE_PX = 160;

const VIEWS: [number, number][] = [];
for (let az = 0; az < 360; az += 15) for (let el = -80; el <= 80; el += 20) VIEWS.push([az * DEG, el * DEG]);

/** Faces voltadas para o olho: o olho fica a 5 meios lados do centro, sobre o eixo da câmera (perspectiveOrigin no centro). */
function facesVistasDoOlho(az: number, el: number, ortho: boolean): Face[] {
  const { toCamera: d } = cameraBasis(az, el);
  const eye = [d.x * (EYE_PX / HALF), d.y * (EYE_PX / HALF), d.z * (EYE_PX / HALF)];
  return CUBE_FACES.filter((f) => {
    const n = FACE_NORMAL_WORLD[f];
    // Perspectiva: o olho está fora do plano da face (n·olho > 1, em meios lados). Ortogonal: o raio é paralelo a d.
    return ortho ? n[0] * d.x + n[1] * d.y + n[2] * d.z > 1e-9 : n[0] * eye[0]! + n[1] * eye[1]! + n[2] * eye[2]! > 1 + 1e-9;
  });
}

/** Aplica um `matrix3d(...)` plano (z = 0) a um ponto local e devolve a posição na tela (divisão por w). */
function aplicarMatriz(css: string, x: number, y: number): [number, number] {
  const m = css.replace('matrix3d(', '').replace(')', '').split(',').map(Number);
  const w = m[3]! * x + m[7]! * y + m[15]!;
  return [(m[0]! * x + m[4]! * y + m[12]!) / w, (m[1]! * x + m[5]! * y + m[13]!) / w];
}

describe('varredura do ViewCube', () => {
  it('as faces visíveis são exatamente as voltadas para o olho real, sempre entre 1 e 3', () => {
    expect(VIEWS.length).toBe(24 * 9);
    expect(CUBE_PERSPECTIVE_PX).toBe(EYE_PX);
    for (const ortho of [false, true]) {
      for (const [az, el] of VIEWS) {
        const esperadas = facesVistasDoOlho(az, el, ortho);
        const obtidas = visibleFaces(az, el, ortho);
        expect([...obtidas].sort(), `az ${az / DEG} el ${el / DEG} ortho ${ortho}`).toEqual([...esperadas].sort());
        expect(obtidas.length).toBeGreaterThanOrEqual(1);
        expect(obtidas.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it('a ordem de pintura põe a face mais próxima por cima e zera as ocultas', () => {
    for (const ortho of [false, true]) {
      for (const [az, el] of VIEWS) {
        const z = faceStacking(az, el, ortho);
        const vis = visibleFaces(az, el, ortho);
        const { toCamera: d } = cameraBasis(az, el);
        const prof = (f: Face): number => FACE_NORMAL_WORLD[f][0] * d.x + FACE_NORMAL_WORLD[f][1] * d.y + FACE_NORMAL_WORLD[f][2] * d.z;
        for (const f of CUBE_FACES) expect(z[f] > 0, `${f}`).toBe(vis.includes(f));
        for (const a of vis) for (const b of vis) if (prof(a) > prof(b) + 1e-9) expect(z[a]).toBeGreaterThan(z[b]);
      }
    }
  });

  it('nenhuma parte do cubo fica fora do palco de 132 px (nem com a sobra de costura)', () => {
    for (const ortho of [false, true]) {
      for (const [az, el] of VIEWS) {
        for (const f of visibleFaces(az, el, ortho)) {
          for (const [x, y] of faceScreenQuad(f, az, el, ortho, FACE_BLEED_PX)) {
            expect(Math.abs(x), `${f} x az ${az / DEG} el ${el / DEG} ortho ${ortho}`).toBeLessThanOrEqual(STAGE_HALF);
            expect(Math.abs(y), `${f} y az ${az / DEG} el ${el / DEG} ortho ${ortho}`).toBeLessThanOrEqual(STAGE_HALF);
          }
        }
      }
    }
  });

  it('o matrix3d de cada face leva o elemento de 64 px exatamente ao quadrilátero projetado, sem z', () => {
    for (const ortho of [false, true]) {
      for (const [az, el] of VIEWS) {
        for (const f of visibleFaces(az, el, ortho)) {
          const css = faceMatrix(f, az, el, ortho);
          const m = css.replace('matrix3d(', '').replace(')', '').split(',').map(Number);
          // Transformação plana: nenhum termo de profundidade (nada de preserve-3d para o navegador fatiar).
          expect([m[2], m[6], m[8], m[9], m[11], m[14]]).toEqual([0, 0, 0, 0, 0, 0]);
          expect(m[10]).toBe(1);
          const alvo = faceScreenQuad(f, az, el, ortho, FACE_BLEED_PX);
          [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]].forEach(([x, y], i) => {
            const [px, py] = aplicarMatriz(css, x!, y!);
            expect(px).toBeCloseTo(alvo[i]![0], 3);
            expect(py).toBeCloseTo(alvo[i]![1], 3);
          });
        }
      }
    }
  });

  it('faces vizinhas visíveis dividem a aresta na tela: o cubo não abre fresta', () => {
    const perto = (a: [number, number], b: [number, number]): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
    for (const ortho of [false, true]) {
      for (const [az, el] of VIEWS) {
        const vis = visibleFaces(az, el, ortho);
        for (let i = 0; i < vis.length; i++)
          for (let j = i + 1; j < vis.length; j++) {
            const a = faceScreenQuad(vis[i]!, az, el, ortho);
            const b = faceScreenQuad(vis[j]!, az, el, ortho);
            const comuns = a.filter((p) => b.some((q) => perto(p, q))).length;
            // Duas faces visíveis de um cubo são sempre vizinhas (dividem uma aresta, isto é, dois cantos).
            expect(comuns, `${vis[i]}+${vis[j]} az ${az / DEG} el ${el / DEG} ortho ${ortho}`).toBe(2);
          }
      }
    }
  });

  it('o clique acerta cada célula (face, aresta e canto) visível, nas duas projeções', () => {
    let conferidas = 0;
    for (const ortho of [false, true]) {
      for (const [az, el] of VIEWS) {
        for (const f of visibleFaces(az, el, ortho)) {
          for (let row = 0; row < 3; row++)
            for (let col = 0; col < 3; col++) {
              const [x, y] = projectCubePoint(cellCenter(f, row, col), az, el, ortho);
              expect(zoneAtPoint(az, el, x, y, HALF, ortho)?.id, `${f} ${row}${col} az ${az / DEG} el ${el / DEG} ortho ${ortho}`).toBe(
                zoneId(cellSign(f, row, col)),
              );
              conferidas++;
            }
        }
      }
    }
    expect(conferidas).toBeGreaterThan(3000);
  });
});
