#!/usr/bin/env node
// Comparador lado a lado (Hestia | Blender | Diferença ΔE) + resumo JSON + relatório HTML.
//
// Uso:
//   node scripts/render-blender/compare.mjs --scenes tests/render/blender-bench/scenes --out tests/render/out/blender-bench

import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from '../render-compare/png.mjs';
import { avaliarParImagens, ranquearLacunas } from './compare_lib.mjs';
import { gerarRelatorioHtml } from './report_html.mjs';

function flag(args, nome, padrao) {
  const idx = args.indexOf(nome);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : padrao;
}

function lerJsonOpcional(arquivo) {
  if (!fs.existsSync(arquivo)) return {};
  return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
}

function listarCenas(scenesPath) {
  const st = fs.statSync(scenesPath);
  if (st.isFile()) return [scenesPath];
  return fs
    .readdirSync(scenesPath)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => path.join(scenesPath, f));
}

function main() {
  const args = process.argv.slice(2);
  const scenesPath = path.resolve(flag(args, '--scenes', 'tests/render/blender-bench/scenes'));
  const outDir = path.resolve(flag(args, '--out', 'tests/render/out/blender-bench'));
  const strict = args.includes('--strict');
  const arquivosCena = listarCenas(scenesPath);

  const resultados = [];
  const pendentes = [];

  for (const arquivo of arquivosCena) {
    const spec = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    const dirCena = path.join(outDir, spec.id);
    const hPath = path.join(dirCena, 'hestia.png');
    const bPath = path.join(dirCena, 'blender.png');
    if (!fs.existsSync(hPath) || !fs.existsSync(bPath)) {
      pendentes.push({ id: spec.id, hestia: fs.existsSync(hPath), blender: fs.existsSync(bPath) });
      continue;
    }

    const hestiaImg = decodePng(fs.readFileSync(hPath));
    const blenderImg = decodePng(fs.readFileSync(bPath));
    const metaHestia = lerJsonOpcional(path.join(dirCena, 'hestia.meta.json'));
    const metaBlender = lerJsonOpcional(path.join(dirCena, 'blender.meta.json'));

    const res = avaliarParImagens({
      id: spec.id,
      name: spec.name,
      aspect: spec.aspect,
      description: spec.description ?? '',
      hestiaImg,
      blenderImg,
      metaHestia,
      metaBlender,
    });

    fs.writeFileSync(path.join(dirCena, 'diferenca.png'), encodePng(res.heatmapImg));
    fs.writeFileSync(path.join(dirCena, 'comparacao.png'), encodePng(res.tripticoImg));
    resultados.push(res);
  }

  if (strict && pendentes.length > 0) {
    console.error('Cenas sem par completo:', JSON.stringify(pendentes));
    process.exit(2);
  }

  const lacunas = ranquearLacunas(resultados);
  const html = gerarRelatorioHtml(resultados, lacunas);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'relatorio.html'), html, 'utf8');

  const resumo = {
    cenasAvaliadas: resultados.length,
    pendentes,
    notaMedia: resultados.length
      ? Number((resultados.reduce((s, r) => s + r.nota, 0) / resultados.length).toFixed(2))
      : 0,
    lacunasPorPrioridade: lacunas,
    cenas: resultados.map((r) => ({
      id: r.id,
      name: r.name,
      aspect: r.aspect,
      nota: r.nota,
      ssim: Number(r.ssim.toFixed(4)),
      deltaE: {
        mean: Number(r.deltaE.mean.toFixed(2)),
        p95: Number(r.deltaE.p95.toFixed(2)),
        max: Number(r.deltaE.max.toFixed(2)),
      },
      lumDiff: {
        meanDiff: Number(r.lumDiff.meanDiff.toFixed(4)),
        bias: Number(r.lumDiff.bias.toFixed(4)),
        rmse: Number(r.lumDiff.rmse.toFixed(4)),
      },
      tempos: r.tempos,
    })),
  };
  fs.writeFileSync(path.join(outDir, 'resumo.json'), JSON.stringify(resumo, null, 2), 'utf8');

  console.log(`Comparadas ${resultados.length} cena(s). Relatório: ${path.join(outDir, 'relatorio.html')}`);
  for (const l of lacunas) {
    console.log(
      `#${l.prioridade} ${l.id} (${l.aspect}) nota=${l.nota.toFixed(2)} SSIM=${l.ssim.toFixed(3)} dE=${l.deltaEMean.toFixed(1)} lumBias=${(l.lumBias * 100).toFixed(1)}% -> ${l.diagnostico}`,
    );
  }
}

main();
