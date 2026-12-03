import { describe, expect, it } from 'vitest';
import {
  avaliarParImagens,
  calcularNotaAspecto,
  comporTriptico,
  diferencaLuminancia,
  ranquearLacunas,
} from '../../../scripts/render-blender/compare_lib.mjs';
import { gerarRelatorioHtml } from '../../../scripts/render-blender/report_html.mjs';

function imagemSolida(width: number, height: number, r: number, g: number, b: number) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  }
  return { width, height, data };
}

function imagemGradiente(width: number, height: number, desloc: number) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const v = Math.max(0, Math.min(255, Math.round((x / Math.max(1, width - 1)) * 200) + desloc));
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('compare_lib (banco Hestia x Blender)', () => {
  it('imagens idênticas obtêm nota 10, SSIM 1 e ΔE/ΔLum zero', () => {
    const img = imagemGradiente(32, 32, 20);
    const res = avaliarParImagens({
      id: '01-cornell-box',
      name: 'Cornell',
      aspect: 'gi',
      hestiaImg: img,
      blenderImg: img,
      metaHestia: { elapsedMs: 120 },
      metaBlender: { elapsedMs: 1200 },
    });
    expect(res.nota).toBe(10);
    expect(res.ssim).toBeCloseTo(1, 6);
    expect(res.deltaE.mean).toBeCloseTo(0, 6);
    expect(res.lumDiff.meanDiff).toBeCloseTo(0, 6);
    expect(res.tempos.speedup).toBe(10);
    expect(res.tripticoImg.width).toBe(32 * 3 + 4);
    expect(res.tripticoImg.height).toBe(32);
  });

  it('detecta viés positivo/negativo de luminância e compõe tríptico', () => {
    const a = imagemSolida(24, 24, 180, 180, 180);
    const b = imagemSolida(24, 24, 100, 100, 100);
    const lum = diferencaLuminancia(a, b);
    expect(lum.bias).toBeGreaterThan(0.25);
    expect(lum.meanDiff).toBeCloseTo(lum.bias, 6);

    const tri = comporTriptico(a, b, a);
    expect(tri.width).toBe(24 * 3 + 4);
    expect(tri.data[0]).toBe(180);
    expect(tri.data[(24 + 2) * 4]).toBe(100);
  });

  it('ranqueia da menor nota para a maior e gera HTML com prioridades e métricas', () => {
    const refImg = imagemGradiente(32, 32, 0);
    const bom = avaliarParImagens({
      id: '04-sol-cubo-ao',
      name: 'Sol',
      aspect: 'shadows_ao',
      hestiaImg: imagemGradiente(32, 32, 5),
      blenderImg: refImg,
    });
    const distante = avaliarParImagens({
      id: '03-vidro-agua',
      name: 'Vidro',
      aspect: 'glass_refraction',
      hestiaImg: imagemSolida(32, 32, 240, 60, 40),
      blenderImg: refImg,
    });

    const lacunas = ranquearLacunas([bom, distante]);
    expect(lacunas[0]!.id).toBe('03-vidro-agua');
    expect(lacunas[0]!.prioridade).toBe(1);
    expect(lacunas[1]!.id).toBe('04-sol-cubo-ao');

    const html = gerarRelatorioHtml([bom, distante], lacunas);
    expect(html).toContain('Onde o Hestia está mais longe do Cycles');
    expect(html).toContain('03-vidro-agua');
    expect(html).toContain('04-sol-cubo-ao');
    expect(html).toContain('data:image/png;base64,');
    expect(calcularNotaAspecto({ ssim: 0.99, deltaEMean: 1, lumMeanDiff: 0.005 })).toBeGreaterThan(9);
  });
});
