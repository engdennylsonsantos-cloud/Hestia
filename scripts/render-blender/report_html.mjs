// Relatório HTML autocontido com comparativo Hestia x Blender Cycles, notas por aspecto e ranking de lacunas.
import { encodePng } from '../render-compare/png.mjs';

function esc(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dataUri(img) {
  return `data:image/png;base64,${encodePng(img).toString('base64')}`;
}

function fmtMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms.toFixed(0)} ms`;
}

function badgeNota(nota) {
  if (nota >= 8.0) return 'ok';
  if (nota >= 6.0) return 'mid';
  return 'low';
}

export function gerarRelatorioHtml(resultados, lacunas, { titulo = 'Banco Hestia × Blender Cycles' } = {}) {
  const mediaNota = resultados.length ? resultados.reduce((s, r) => s + r.nota, 0) / resultados.length : 0;
  const mediaSsim = resultados.length ? resultados.reduce((s, r) => s + r.ssim, 0) / resultados.length : 0;
  const mediaDe = resultados.length ? resultados.reduce((s, r) => s + r.deltaE.mean, 0) / resultados.length : 0;
  const mediaLum = resultados.length ? resultados.reduce((s, r) => s + r.lumDiff.meanDiff, 0) / resultados.length : 0;

  const linhasLacunas = lacunas
    .map(
      (l) => `<tr>
        <td>#${l.prioridade}</td>
        <td><code>${esc(l.id)}</code></td>
        <td>${esc(l.name)}</td>
        <td>${esc(l.aspect)}</td>
        <td><span class="nota ${badgeNota(l.nota)}">${l.nota.toFixed(2)}</span></td>
        <td>${l.ssim.toFixed(4)}</td>
        <td>${l.deltaEMean.toFixed(2)}</td>
        <td>${(l.lumBias >= 0 ? '+' : '') + (l.lumBias * 100).toFixed(1)}%</td>
        <td>${esc(l.diagnostico)}</td>
      </tr>`,
    )
    .join('\n');

  const cartoes = resultados
    .map(
      (r) => `<article class="card" id="${esc(r.id)}">
        <header>
          <div>
            <h2>${esc(r.name)} <small>(<code>${esc(r.id)}</code> · ${esc(r.aspect)})</small></h2>
            ${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}
          </div>
          <span class="nota big ${badgeNota(r.nota)}">${r.nota.toFixed(2)} / 10</span>
        </header>
        <div class="triptico-labels">
          <span>Hestia</span>
          <span>Blender Cycles (referência)</span>
          <span>Diferença (ΔE2000 · escala 0..10)</span>
        </div>
        <img class="triptico" src="${dataUri(r.tripticoImg)}" alt="${esc(r.id)} lado a lado">
        <div class="metrics">
          <div><span>SSIM (Y)</span><strong>${r.ssim.toFixed(4)}</strong></div>
          <div><span>ΔE médio / P95</span><strong>${r.deltaE.mean.toFixed(2)} / ${r.deltaE.p95.toFixed(2)}</strong></div>
          <div><span>|ΔLum| média</span><strong>${(r.lumDiff.meanDiff * 100).toFixed(2)}%</strong></div>
          <div><span>Viés luminância</span><strong>${(r.lumDiff.bias >= 0 ? '+' : '') + (r.lumDiff.bias * 100).toFixed(2)}%</strong></div>
          <div><span>Tempo Hestia</span><strong>${fmtMs(r.tempos.hestiaMs)}</strong></div>
          <div><span>Tempo Cycles</span><strong>${fmtMs(r.tempos.blenderMs)}${r.tempos.speedup ? ` (${r.tempos.speedup}×)` : ''}</strong></div>
        </div>
      </article>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${esc(titulo)}</title>
<style>
  :root { color-scheme: dark; --bg:#0f1217; --card:#171c24; --line:#28303d; --fg:#e6edf3; --muted:#9aa6b8; --ok:#2ea043; --mid:#d29922; --low:#f85149; }
  body { margin:0; padding:24px; background:var(--bg); color:var(--fg); font:14px/1.5 system-ui,-apple-system,sans-serif; }
  h1,h2 { margin:0 0 8px; }
  h1 { font-size:22px; }
  .sub { color:var(--muted); margin:0 0 20px; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px; margin-bottom:24px; }
  .kpi,.card { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:14px; }
  .kpi span { display:block; font-size:12px; color:var(--muted); }
  .kpi strong { font-size:20px; }
  table { width:100%; border-collapse:collapse; background:var(--card); border:1px solid var(--line); border-radius:8px; overflow:hidden; margin-bottom:28px; }
  th,td { padding:9px 10px; border-bottom:1px solid var(--line); text-align:left; font-size:13px; }
  th { background:#1c232d; color:var(--muted); font-weight:600; }
  .nota { display:inline-block; padding:2px 8px; border-radius:999px; font-weight:700; font-size:12px; }
  .nota.big { font-size:14px; padding:4px 12px; }
  .nota.ok { background:rgba(46,160,67,.2); color:#6fdd8b; }
  .nota.mid { background:rgba(210,153,34,.2); color:#f2cc60; }
  .nota.low { background:rgba(248,81,73,.2); color:#ffa198; }
  .card { margin-bottom:20px; }
  .card header { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:10px; }
  .card h2 { font-size:16px; }
  .card small { font-weight:400; color:var(--muted); }
  .desc { margin:2px 0 0; color:var(--muted); font-size:13px; }
  .triptico-labels { display:grid; grid-template-columns:repeat(3,1fr); text-align:center; font-size:12px; color:var(--muted); margin-bottom:4px; }
  .triptico { width:100%; height:auto; display:block; border-radius:4px; border:1px solid var(--line); }
  .metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:8px; margin-top:10px; }
  .metrics div { background:#11151c; border:1px solid var(--line); border-radius:6px; padding:6px 10px; }
  .metrics span { display:block; font-size:11px; color:var(--muted); }
  .metrics strong { font-size:13px; }
  code { font-family:ui-monospace,monospace; font-size:12px; color:#9cd1ff; }
</style>
</head>
<body>
  <h1>${esc(titulo)}</h1>
  <p class="sub">Comparação sintética por aspecto isolado: Hestia vs Blender Cycles (AgX, exposição manual alinhada).</p>

  <section class="kpis">
    <div class="kpi"><span>Cenas avaliadas</span><strong>${resultados.length}</strong></div>
    <div class="kpi"><span>Nota média</span><strong>${mediaNota.toFixed(2)} / 10</strong></div>
    <div class="kpi"><span>SSIM médio (Y)</span><strong>${mediaSsim.toFixed(4)}</strong></div>
    <div class="kpi"><span>ΔE2000 médio</span><strong>${mediaDe.toFixed(2)}</strong></div>
    <div class="kpi"><span>|ΔLuminância| médio</span><strong>${(mediaLum * 100).toFixed(2)}%</strong></div>
  </section>

  <h2>Onde o Hestia está mais longe do Cycles (ordem de prioridade)</h2>
  <table>
    <thead>
      <tr>
        <th>Prioridade</th><th>ID</th><th>Cena</th><th>Aspecto</th><th>Nota</th>
        <th>SSIM</th><th>ΔE médio</th><th>Viés Lum</th><th>Diagnóstico</th>
      </tr>
    </thead>
    <tbody>
      ${linhasLacunas}
    </tbody>
  </table>

  <h2>Comparação detalhada por cena</h2>
  ${cartoes}
</body>
</html>`;
}
