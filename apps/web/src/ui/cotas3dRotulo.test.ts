import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import type { CotaTemp3D } from '@hestia/tools';
import { ALTURA_ROTULO_PX, FOLGA_PX, LARGURA_ROTULO_PX, posicaoDoRotulo, projetarParaTela } from './Cotas3DOverlay.tsx';

/*
 * Rótulo da cota temporária no 3D: a borda do rótulo clicável nunca fica a menos de FOLGA_PX do cursor, em qualquer direção da
 * cota (antes só o CENTRO ficava a 40 px: um rótulo horizontal a 14 px da borda engolia o clique de um ajuste pequeno do cursor).
 */

const rect = { width: 1100, height: 600 };
function camera(): PerspectiveCamera {
  const c = new PerspectiveCamera(38, rect.width / rect.height, 0.05, 500);
  c.up.set(0, 0, 1);
  c.position.set(14, -8, 12);
  c.lookAt(4, 3, 0);
  c.updateMatrixWorld(true);
  return c;
}
const cota = (a: [number, number, number], b: [number, number, number]): CotaTemp3D => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return { key: 'k', a, b, valor: d, direcao: 'u+', dir: [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d], tipo: 'parede', editavel: true };
};

describe('posição do rótulo da cota temporária', () => {
  it.each([
    ['cota curta para a direita', [4, 3, 0], [4.4, 3, 0]],
    ['cota curta para o fundo', [4, 3, 0], [4, 3.4, 0]],
    ['cota longa na diagonal', [4, 3, 0], [8, 7, 0]],
    ['cota vertical', [4, 3, 0], [4, 3, 1.2]],
  ] as const)('%s: a borda do rótulo fica a pelo menos FOLGA_PX do cursor', (_n, a, b) => {
    const v = { camera: camera(), rect };
    const c = cota([...a] as [number, number, number], [...b] as [number, number, number]);
    const pa = projetarParaTela(v.camera, rect, c.a)!;
    const pos = posicaoDoRotulo(v, c)!;
    const dx = Math.abs(pos.x - pa.x);
    const dy = Math.abs(pos.y - pa.y);
    // O cursor fora da caixa do rótulo ampliada pela folga (distância de Chebyshev às bordas).
    const foraX = dx - LARGURA_ROTULO_PX / 2;
    const foraY = dy - ALTURA_ROTULO_PX / 2;
    expect(Math.max(foraX, foraY)).toBeGreaterThanOrEqual(FOLGA_PX * 0.7 - 0.01);
  });
});

import { cliqueEhDeEdicao, DWELL_ROTULO_MS } from './Cotas3DOverlay.tsx';

describe('clique sobre o rótulo da cota', () => {
  it('logo após o cursor entrar no rótulo o clique é de quem coloca o ponto; parado, é edição', () => {
    expect(cliqueEhDeEdicao(1000, 1000 + DWELL_ROTULO_MS - 1)).toBe(false);
    expect(cliqueEhDeEdicao(1000, 1000 + DWELL_ROTULO_MS)).toBe(true);
    expect(cliqueEhDeEdicao(undefined, 5000)).toBe(false);
  });
});
