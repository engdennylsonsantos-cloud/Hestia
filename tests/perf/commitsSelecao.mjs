// Conta commits do React (e renders de FamiliesTree) por clique e por caixa de seleção na planta; falha se passar do limite.
// Uso: PERF_URL=http://127.0.0.1:5230/ PERF_PROJETO=projeto.json node tests/perf/commitsSelecao.mjs
//   (com o servidor de desenvolvimento do vite os nomes dos componentes existem; no build minificado FamiliesTree não é contado).
// Os commits contados começam no soltar do mouse: o movimento do ponteiro (cursor, cotas temporárias) não é seleção.
import { chromium } from 'playwright-core';
import { existsSync, readFileSync } from 'node:fs';

const BASE = process.env.PERF_URL ?? 'http://127.0.0.1:5230/';
const LIMITE = Number(process.env.PERF_LIMITE ?? 2);
const REPS = Number(process.env.PERF_REPS ?? 5);
const exe = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)];

const INIT = `(() => {
  const m = window.__c = { on: false, commits: 0, fam: 0 };
  const nome = (f) => { const t = f.type; return (t && (t.displayName || t.name || (t.type && t.type.name))) || ''; };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    onCommitFiberRoot(id, root) {
      if (!m.on) return; m.commits++;
      const st = [root.current];
      while (st.length) { const f = st.pop(); if ((f.flags & 1) && nome(f) === 'FamiliesTree') m.fam++;
        if (f.alternate && f.child === f.alternate.child) continue; for (let c = f.child; c; c = c.sibling) st.push(c); }
    },
    onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, checkDCE() {} };
})();`;

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript(INIT);
await page.goto(`${BASE}?debug=1`);
await page.waitForFunction(() => window.__hestia, null, { timeout: 180000 });
const texto = readFileSync(process.env.PERF_PROJETO, 'utf8');
await page.evaluate(({ texto }) => { const h = window.__hestia; h.editor.load(h.model.migrateProject(JSON.parse(texto)), 'lag.hestia.json'); h.useUi.setState({ tela: 'editor' }); }, { texto });
await page.waitForSelector('.canvas-wrap canvas', { timeout: 120000 });
await page.waitForFunction(() => window.__hestia.editor.project.levels.length > 1);
await sleep(3000);
await page.evaluate(() => window.__hestia.editor.zoomExtents());
await sleep(1000);
const alvo = await page.evaluate(() => { const e = Object.values(window.__hestia.editor.project.elements).find((x) => x.levelId === 'lv_0' && x.kind === 'component' && x.familyId === 'fam_tomada_2p_t'); return { id: e.id, x: e.x, y: e.y }; });
const mp = (x, y) => page.evaluate(({ x, y }) => { const r = document.querySelector('.canvas-wrap').getBoundingClientRect(); const vp = window.__hestia.editor.viewport(); return { x: r.x + vp.width / 2 + (x - vp.cx) * vp.zoom, y: r.y + vp.height / 2 - (y - vp.cy) * vp.zoom }; }, { x, y });
const ligar = () => page.evaluate(() => { window.__c.commits = 0; window.__c.fam = 0; window.__c.on = true; });
const ler = async () => { await sleep(1200); return page.evaluate(() => { window.__c.on = false; return { commits: window.__c.commits, fam: window.__c.fam }; }); };
const limpar = async () => { await page.evaluate(() => window.__hestia.useUi.setState({ selection: [] })); await sleep(800); };

const res = { clique: [], caixa: [], definir: [] };
for (let i = 0; i < REPS; i++) {
  await limpar();
  const p = await mp(alvo.x, alvo.y);
  await page.mouse.move(p.x, p.y); await sleep(400); await page.mouse.down(); await sleep(200);
  await ligar(); await page.mouse.up(); res.clique.push(await ler());

  await limpar();
  const a = await mp(-0.5, -0.5), b = await mp(7.5, 9.5);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await sleep(300);
  await ligar(); await page.mouse.up(); res.caixa.push(await ler());

  await limpar();
  await ligar(); await page.evaluate((id) => window.__hestia.useUi.setState({ selection: [id] }), alvo.id); res.definir.push(await ler());
}
await browser.close();

let falhou = false;
for (const [nome, v] of Object.entries(res)) {
  const c = med(v.map((x) => x.commits)); const pior = Math.max(...v.map((x) => x.commits)); const fam = Math.max(...v.map((x) => x.fam));
  const ok = c <= LIMITE && fam === 0;
  if (!ok) falhou = true;
  console.log(`${nome}: commits mediana ${c} pior ${pior} (limite ${LIMITE}); FamiliesTree renders ${fam}${ok ? '' : '  <-- FALHA'}`);
}
process.exit(falhou ? 1 : 0);
