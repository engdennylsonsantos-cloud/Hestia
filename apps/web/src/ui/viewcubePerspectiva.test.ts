import { describe, expect, it } from 'vitest';
import { POLE_ELEVATION, cameraBasis } from '@hestia/render';
import {
  CUBE_FACES,
  CUBE_HALF_PX,
  CUBE_PERSPECTIVE_PX,
  cellCenter,
  cellSign,
  zoneAtPoint,
  zoneId,
  type Face,
} from './viewcube.ts';

/**
 * Perspectiva do ViewCube: em perspectiva o cubo ganha profundidade e o teste de acerto segue o mesmo olho; em
 * ortogonal o desenho (e o clique) fica como antes. Os valores de referência são literais.
 */

const HALF = CUBE_HALF_PX;
/** Distância do olho ao plano do cubo no desenho em perspectiva (5 meios lados de 32 px). */
const EYE_PX = 160;

/** Vistas de teste: as mesmas da suíte do cubo (quadrantes e elevações baixas, médias e de polo). */
const VIEWS: [number, number][] = [];
for (const az of [-180, -135, -90, -45, 0, 45, 90, 135, 179])
  for (const el of [-POLE_ELEVATION, -1.1, -0.3, 0, 0.5, 1.2, POLE_ELEVATION]) VIEWS.push([(az * Math.PI) / 180, el]);

/** Normal de saída de cada face no mundo (x leste, y norte, z para cima). */
const FACE_N: Record<Face, [number, number, number]> = {
  front: [0, -1, 0],
  back: [0, 1, 0],
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 0, 1],
  bottom: [0, 0, -1],
};

/**
 * Tela CSS (x para a direita, y para baixo, em px a partir do centro) de um ponto do cubo unitário, com o olho a
 * `EYE_PX` do plano do cubo. Independente da implementação: é a projeção em perspectiva do desenho.
 */
function projectPerspective(p: readonly [number, number, number], az: number, el: number): [number, number] {
  const { toCamera: d, right: r, up: u } = cameraBasis(az, el);
  const dot = (v: { x: number; y: number; z: number }): number => p[0] * v.x + p[1] * v.y + p[2] * v.z;
  const sx = HALF * dot(r);
  const sy = -HALF * dot(u);
  const sz = HALF * dot(d);
  const k = EYE_PX / (EYE_PX - sz);
  return [sx * k, sy * k];
}

describe('profundidade do ViewCube em perspectiva', () => {
  it('o olho fica a 160 px do plano do cubo (cinco meios lados)', () => {
    expect(CUBE_PERSPECTIVE_PX).toBe(160);
  });

  it('em perspectiva o centro de cada célula visível cai na própria zona', () => {
    let checked = 0;
    for (const [az, el] of VIEWS) {
      const { toCamera: d } = cameraBasis(az, el);
      for (const f of CUBE_FACES) {
        const n = FACE_N[f];
        const facing = n[0] * d.x + n[1] * d.y + n[2] * d.z;
        // Em perspectiva a face só aparece quando o olho está do lado de fora do plano dela (n·olho > 1).
        if (facing <= HALF / EYE_PX + 1e-9) continue;
        for (let row = 0; row < 3; row++)
          for (let col = 0; col < 3; col++) {
            const [x, y] = projectPerspective(cellCenter(f, row, col), az, el);
            expect(zoneAtPoint(az, el, x, y, HALF, false)?.id, `${f} ${row}${col} az ${az} el ${el}`).toBe(
              zoneId(cellSign(f, row, col)),
            );
            checked++;
          }
      }
    }
    expect(checked).toBeGreaterThan(900);
  });

  it('acompanha o novo desenho nos dois sentidos: um ponto que só existe em perspectiva e outro que só existe em ortogonal', () => {
    const az = -Math.PI / 4;
    const el = 0.5;
    // Canto de trás: em ortogonal ainda é topo-traseira-esquerda; na perspectiva ele encolhe para fora da tela.
    expect(zoneAtPoint(az, el, 0, -44, HALF, true)?.id).toBe('top-back-left');
    expect(zoneAtPoint(az, el, 0, -44, HALF, false)).toBeNull();
    // Canto de trás e direita: na perspectiva ele cresce e passa a ser clicável.
    expect(zoneAtPoint(az, el, 40, -32, HALF, true)).toBeNull();
    expect(zoneAtPoint(az, el, 40, -32, HALF, false)?.id).toBe('top-back-right');
    // Uma borda que muda de terço entre as duas projeções.
    expect(zoneAtPoint(az, el, 10, -40, HALF, true)?.id).toBe('top-back');
    expect(zoneAtPoint(az, el, 10, -40, HALF, false)?.id).toBe('top-back-left');
  });

  it('o centro da tela é a mesma zona nas duas projeções (o eixo da câmera não muda)', () => {
    for (const [az, el] of VIEWS) {
      const ortho = zoneAtPoint(az, el, 0, 0, HALF, true);
      const persp = zoneAtPoint(az, el, 0, 0, HALF, false);
      expect(persp?.id, `az ${az} el ${el}`).toBe(ortho?.id);
    }
  });

  it('em perspectiva também não há zona no vão do palco (60 px do centro)', () => {
    for (const [az, el] of VIEWS) {
      for (const [x, y] of [[60, 0], [0, -60], [-60, 0], [0, 60]] as const) {
        expect(zoneAtPoint(az, el, x, y, HALF, false), `az ${az} el ${el} em (${x}, ${y})`).toBeNull();
      }
    }
  });
});
