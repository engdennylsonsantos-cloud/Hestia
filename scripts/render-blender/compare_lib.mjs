// Métricas puras, composição lado a lado (Hestia | Blender | Diferença) e ranqueamento de lacunas.
import { deltaEMap, estatisticasDoMapa, ssimY, srgbToLinear } from '../render-compare/metrics.mjs';
import { pintarHeatmap } from '../render-compare/report.mjs';

function validarPar(a, b, quem) {
  if (!a || !b || !a.data || !b.data) throw new Error(`${quem}: imagem ausente`);
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`${quem}: dimensões diferentes (${a.width}x${a.height} × ${b.width}x${b.height})`);
  }
}

export function diferencaLuminancia(a, b) {
  validarPar(a, b, 'diferencaLuminancia');
  const n = a.width * a.height;
  let sumA = 0;
  let sumB = 0;
  let sumAbs = 0;
  let sumSq = 0;
  let sumLinA = 0;
  let sumLinB = 0;
  let sumLinAbs = 0;

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const ya = (0.2126 * a.data[o] + 0.7152 * a.data[o + 1] + 0.0722 * a.data[o + 2]) / 255;
    const yb = (0.2126 * b.data[o] + 0.7152 * b.data[o + 1] + 0.0722 * b.data[o + 2]) / 255;
    const la = 0.2126 * srgbToLinear(a.data[o]) + 0.7152 * srgbToLinear(a.data[o + 1]) + 0.0722 * srgbToLinear(a.data[o + 2]);
    const lb = 0.2126 * srgbToLinear(b.data[o]) + 0.7152 * srgbToLinear(b.data[o + 1]) + 0.0722 * srgbToLinear(b.data[o + 2]);
    const diff = ya - yb;
    sumA += ya;
    sumB += yb;
    sumAbs += Math.abs(diff);
    sumSq += diff * diff;
    sumLinA += la;
    sumLinB += lb;
    sumLinAbs += Math.abs(la - lb);
  }

  return {
    meanHestia: sumA / n,
    meanBlender: sumB / n,
    meanDiff: sumAbs / n,
    bias: (sumA - sumB) / n,
    rmse: Math.sqrt(sumSq / n),
    linearMeanHestia: sumLinA / n,
    linearMeanBlender: sumLinB / n,
    linearMeanDiff: sumLinAbs / n,
  };
}

export function calcularNotaAspecto({ ssim, deltaEMean, lumMeanDiff }) {
  const sSsim = Math.max(0, Math.min(1, (ssim - 0.35) / 0.65)) * 10;
  const sDe = Math.max(0, 10 - deltaEMean * 0.45);
  const sLum = Math.max(0, 10 - lumMeanDiff * 35);
  return Number((0.45 * sSsim + 0.35 * sDe + 0.20 * sLum).toFixed(2));
}

export function comporTriptico(hestia, blender, diferenca) {
  validarPar(hestia, blender, 'comporTriptico');
  validarPar(hestia, diferenca, 'comporTriptico');
  const w = hestia.width;
  const h = hestia.height;
  const sep = 2;
  const totalW = w * 3 + sep * 2;
  const data = new Uint8Array(totalW * h * 4);
  for (let i = 0; i < totalW * h; i++) {
    const o = i * 4;
    data[o] = 26;
    data[o + 1] = 29;
    data[o + 2] = 36;
    data[o + 3] = 255;
  }
  const copiar = (img, destX) => {
    for (let y = 0; y < h; y++) {
      const srcRow = y * w * 4;
      const dstRow = (y * totalW + destX) * 4;
      data.set(img.data.subarray(srcRow, srcRow + w * 4), dstRow);
    }
  };
  copiar(hestia, 0);
  copiar(blender, w + sep);
  copiar(diferenca, w * 2 + sep * 2);
  return { width: totalW, height: h, data };
}

function diagnosticarLacuna(r) {
  const partes = [];
  if (Math.abs(r.lumDiff.bias) >= 0.03) {
    partes.push(r.lumDiff.bias > 0 ? 'Hestia mais claro que Cycles' : 'Hestia mais escuro que Cycles');
  }
  if (r.deltaE.mean >= 6.0) {
    partes.push(`desvio de cor alto (ΔE médio ${r.deltaE.mean.toFixed(1)})`);
  }
  if (r.ssim < 0.85) {
    partes.push(`estrutura/contraste distante (SSIM ${r.ssim.toFixed(3)})`);
  }
  if (partes.length === 0) {
    partes.push('próximo da referência em luminância, cor e estrutura');
  }
  return partes.join('; ');
}

export function avaliarParImagens({ id, name, aspect, description = '', hestiaImg, blenderImg, metaHestia = {}, metaBlender = {} }) {
  validarPar(hestiaImg, blenderImg, `avaliarParImagens(${id})`);
  const lumDiff = diferencaLuminancia(hestiaImg, blenderImg);
  const deMap = deltaEMap(hestiaImg, blenderImg);
  const deltaE = estatisticasDoMapa(deMap);
  const ssim = ssimY(hestiaImg, blenderImg);
  const heatmap = pintarHeatmap(deMap, hestiaImg.width, hestiaImg.height);
  const triptico = comporTriptico(hestiaImg, blenderImg, heatmap);
  const nota = calcularNotaAspecto({ ssim, deltaEMean: deltaE.mean, lumMeanDiff: lumDiff.meanDiff });
  const hestiaMs = typeof metaHestia.elapsedMs === 'number' ? metaHestia.elapsedMs : null;
  const blenderMs = typeof metaBlender.elapsedMs === 'number' ? metaBlender.elapsedMs : null;
  const speedup = hestiaMs && blenderMs && hestiaMs > 0 ? Number((blenderMs / hestiaMs).toFixed(2)) : null;

  return {
    id,
    name,
    aspect,
    description,
    width: hestiaImg.width,
    height: hestiaImg.height,
    lumDiff,
    deltaE,
    ssim,
    nota,
    tempos: { hestiaMs, blenderMs, speedup },
    hestiaImg,
    blenderImg,
    heatmapImg: heatmap,
    tripticoImg: triptico,
  };
}

export function ranquearLacunas(resultados) {
  const ordenados = [...resultados].sort((a, b) => a.nota - b.nota || b.deltaE.mean - a.deltaE.mean || a.id.localeCompare(b.id));
  return ordenados.map((r, idx) => ({
    prioridade: idx + 1,
    id: r.id,
    name: r.name,
    aspect: r.aspect,
    nota: r.nota,
    ssim: Number(r.ssim.toFixed(4)),
    deltaEMean: Number(r.deltaE.mean.toFixed(2)),
    deltaEP95: Number(r.deltaE.p95.toFixed(2)),
    lumMeanDiff: Number(r.lumDiff.meanDiff.toFixed(4)),
    lumBias: Number(r.lumDiff.bias.toFixed(4)),
    diagnostico: diagnosticarLacuna(r),
  }));
}
