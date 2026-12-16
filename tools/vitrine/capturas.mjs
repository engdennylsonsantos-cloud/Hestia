// Capturas da casa vitrine: sobe o servidor de desenvolvimento do app, abre o projeto e grava plantas e vistas 3D em PNG
// pela captura do próprio app (a mesma que a IA usa). Encerra o servidor e o navegador ao fim (por PID).
//   node tools/vitrine/capturas.mjs <projeto.hestia.json> <pasta-saida> [prefixo]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [arquivo, saida, prefixo = ''] = process.argv.slice(2);
const PORTA = Number(process.env.VITRINE_PORTA ?? 5241);
const SO = process.env.VITRINE_SO ?? ''; // lista de nomes a gerar (vírgula); vazio = todos
mkdirSync(saida, { recursive: true });
// vários projetos: 'a.json::pref-a,b.json::pref-b' (cada um com o próprio prefixo)
const LOTE = arquivo.split(',').map((x) => { const [f, pr] = x.split('::'); return { texto: readFileSync(f, 'utf8'), prefixo: pr ?? prefixo }; });

const vite = spawn(process.execPath, [path.join(ROOT, 'node_modules/.bin/vite'), '--port', String(PORTA), '--host', '127.0.0.1', '--strictPort'], { cwd: path.join(ROOT, 'apps/web'), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
console.log(`vite pid ${vite.pid}`);
const pronto = new Promise((ok, falha) => {
  const t = setTimeout(() => falha(new Error('vite não subiu')), 120000);
  vite.stdout.on('data', (d) => { if (String(d).includes('Local')) { clearTimeout(t); ok(); } });
  vite.stderr.on('data', (d) => process.stderr.write(d));
});

// Câmeras: olho e alvo em metros (x leste, y norte, z para cima)
const ALVO = { x: 10, y: 15, z: 2.6 };
const VISTAS3D = [
  ['01-perspectiva-rua-sudoeste', { eye: { x: -9, y: -12, z: 9 }, target: ALVO, fov: 40 }],
  ['02-perspectiva-fundos-nordeste', { eye: { x: 30, y: 46, z: 11 }, target: { x: 10, y: 20, z: 2 }, fov: 40 }],
  ['03-perspectiva-piscina-noroeste', { eye: { x: -6, y: 42, z: 5 }, target: { x: 11, y: 22, z: 3 }, fov: 45 }],
  ['04-fachada-sul-rua', { eye: { x: 10, y: -32, z: 3.5 }, target: { x: 10, y: 12, z: 3.2 }, fov: 32 }],
  ['05-fachada-norte-piscina', { eye: { x: 10, y: 66, z: 3.5 }, target: { x: 10, y: 15, z: 3.2 }, fov: 32 }],
  ['06-fachada-leste', { eye: { x: 52, y: 16, z: 3.5 }, target: { x: 10, y: 16, z: 3.2 }, fov: 34 }],
  ['07-fachada-oeste', { eye: { x: -32, y: 16, z: 3.5 }, target: { x: 10, y: 16, z: 3.2 }, fov: 34 }],
  ['08-estar-pe-direito-duplo', { eye: { x: 17.6, y: 13.0, z: 1.6 }, target: { x: 13.5, y: 21.5, z: 3.2 }, fov: 70 }],
  ['22-escada-e-corrimao', { eye: { x: 14.0, y: 12.6, z: 1.6 }, target: { x: 11.4, y: 8.8, z: 1.6 }, fov: 70 }],
  ['09-sacada-e-varanda-gourmet', { eye: { x: 16, y: 31, z: 2.2 }, target: { x: 6, y: 23, z: 3 }, fov: 55 }],
  ['10-varanda-frontal-e-entrada', { eye: { x: 16.5, y: -3, z: 2.0 }, target: { x: 8, y: 6, z: 3.6 }, fov: 55 }],
  ['11-vista-aerea', { eye: { x: 32, y: -10, z: 28 }, target: { x: 10, y: 17, z: 1 }, fov: 40 }],
  ['15-portao-da-garagem', { eye: { x: 7.5, y: -6, z: 1.7 }, target: { x: 6.5, y: 6, z: 1.8 }, fov: 50 }],
  ['17-suite-master-dormir-junto-ao-vidro', { eye: { x: 5.2, y: 17.4, z: 4.7 }, target: { x: 8.6, y: 22.5, z: 4.2 }, fov: 70 }],
  ['18-piscina-prainha-e-spa', { eye: { x: 1.8, y: 34.5, z: 2.6 }, target: { x: 13.5, y: 27.8, z: 0 }, fov: 55 }],
  ['19-suite-2-quarto', { eye: { x: 5.7, y: 9.7, z: 4.75 }, target: { x: 2.0, y: 7.4, z: 3.8 }, fov: 75 }],
  ['20-banho-master', { eye: { x: 4.3, y: 21.5, z: 4.8 }, target: { x: 2.2, y: 17.6, z: 3.7 }, fov: 75 }],
  ['21-varanda-gourmet-bancada', { eye: { x: 9.5, y: 25.7, z: 1.7 }, target: { x: 1.6, y: 23.6, z: 0.9 }, fov: 60 }],
  ['23-lanternim-sobre-a-cobertura', { eye: { x: 24, y: 8, z: 10.5 }, target: { x: 14.5, y: 17, z: 6.6 }, fov: 45 }],
  ['24-estar-cortina-vista-de-fora', { eye: { x: 15, y: 36, z: 4.2 }, target: { x: 14.5, y: 22, z: 4.0 }, fov: 55 }],
  ['25-piscina-degraus-e-banco', { eye: { x: 11.0, y: 33.5, z: 3.3 }, target: { x: 10.4, y: 28.6, z: -0.4 }, fov: 50 }],
  ['16-balanco-sobre-o-terraco', { eye: { x: 21, y: 36, z: 1.2 }, target: { x: 7, y: 23, z: 3.2 }, fov: 50 }],
];
const PLANTAS = [
  ['12-planta-terreo', 'lv_0', { min: { x: -0.5, y: -0.5 }, max: { x: 20.5, y: 32.5 } }],
  ['13-planta-superior', 'lv_1', { min: { x: -0.5, y: 3.0 }, max: { x: 20.5, y: 26.5 } }],
  ['14-planta-cobertura', 'lv_2', { min: { x: -0.5, y: 3.0 }, max: { x: 20.5, y: 26.5 } }],
];
const quer = (n) => !SO || SO.split(',').some((s) => n.startsWith(s));

let browser;
try {
  await pronto;
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan', '--enable-unsafe-webgpu'],
  });
  const page = await browser.newPage({ viewport: { width: 1800, height: 1500 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
  await page.goto(`http://127.0.0.1:${PORTA}/?debug=1`);
  await page.waitForFunction(() => window.__hestia, null, { timeout: 180000 });
  console.log('gpu:', JSON.stringify(await page.evaluate(() => window.__hestia.useUi.getState().gpu ?? null)));
  await page.evaluate(() => window.__hestia.useUi.setState({ tela: 'editor' }));
  await page.waitForTimeout(3000);
  for (const { texto, prefixo } of LOTE) {
    const ok = await page.evaluate((t) => { const r = window.__hestia.editor.openFromText(t, 'casa-vitrine.hestia.json'); window.__hestia.useUi.setState({ tela: 'editor' }); return r; }, texto);
    console.log('aberto', ok);
    await page.waitForTimeout(8000);
    const grava = (nome, b64) => { const f = path.join(saida, `${prefixo}${nome}.png`); writeFileSync(f, Buffer.from(b64, 'base64')); console.log('PNG', f); };
    for (const [nome, levelId] of PLANTAS) {
      if (!quer(nome)) continue;
      await page.evaluate((id) => { window.__hestia.editor.selectLevel(id); }, levelId);
      await page.waitForTimeout(2500);
      await page.evaluate(() => window.__hestia.editor.zoomExtents());
      await page.waitForTimeout(2500);
      const f = path.join(saida, `${prefixo}${nome}.png`);
      await page.locator('.canvas-wrap').first().screenshot({ path: f });
      console.log('PNG', f);
    }
      for (const sid of (process.env.VITRINE_CORTES ?? '').split(',').filter(Boolean)) {
      // a ação de captura devolve o corte em branco (registrado); o corte sai da tela do app
      await page.evaluate(async (id) => (await import('/src/editor/viewTabActions.ts')).activateView({ kind: 'section', viewId: id }), sid);
      await page.waitForTimeout(4000);
      await page.evaluate(() => window.__hestia.editor.zoomExtents?.());
      await page.waitForTimeout(2500);
      const f = path.join(saida, `${prefixo}22-corte-${sid}.png`);
      await page.locator('.canvas-wrap').first().screenshot({ path: f });
      console.log('PNG', f);
    }
  await page.screenshot({ path: path.join(saida, `${prefixo}00-app-planta.png`) });
    await page.evaluate(async () => (await import('/src/editor/viewTabActions.ts')).activateView({ kind: '3d' }));
    await page.evaluate(() => window.__hestia3dModel?.fit?.());
    await page.waitForFunction(() => window.__hestia3dModel, null, { timeout: 180000 });
    await page.waitForTimeout(Number(process.env.VITRINE_ESPERA ?? 15000));
    await page.screenshot({ path: path.join(saida, `${prefixo}00-app-3d.png`) });
    for (const [nome, camera] of VISTAS3D) {
      if (!quer(nome)) continue;
      try {
        const r = await page.evaluate(async (q) => (await window.__hestia.actions()).capture.capture(q), { kind: '3d', camera, width: 1600, height: 1000 });
        grava(nome, r.base64);
      } catch (e) { console.log('falha 3d', nome, String(e).slice(0, 300)); }
    }
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  try { process.kill(-vite.pid, 'SIGTERM'); } catch { /* já saiu */ }
  try { process.kill(vite.pid, 'SIGTERM'); } catch { /* já saiu */ }
}
