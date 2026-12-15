// Pranchas da casa vitrine pelo próprio app: sobe o servidor de desenvolvimento, abre o modelo documentado, exporta o PDF
// do conjunto pelo mesmo caminho do menu (sheetsPdfOf, com as imagens preparadas) e grava uma captura de cada prancha
// (aba da prancha, enquadrada). Encerra o servidor e o navegador ao fim (por PID).
//   node tools/vitrine/pranchas-app.mjs <modelo.hestia.json> <pasta-saida> [arquivo.pdf]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [arquivo, saida, pdf = path.join(saida, 'casa-vitrine-pranchas.pdf')] = process.argv.slice(2);
const PORTA = Number(process.env.VITRINE_PORTA ?? 5243);
mkdirSync(saida, { recursive: true });
const texto = readFileSync(arquivo, 'utf8');

const vite = spawn(process.execPath, [path.join(ROOT, 'node_modules/.bin/vite'), '--port', String(PORTA), '--host', '127.0.0.1', '--strictPort'], { cwd: path.join(ROOT, 'apps/web'), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
console.log(`vite pid ${vite.pid}`);
const pronto = new Promise((ok, falha) => {
  const t = setTimeout(() => falha(new Error('vite não subiu')), 120000);
  vite.stdout.on('data', (d) => { if (String(d).includes('Local')) { clearTimeout(t); ok(); } });
  vite.stderr.on('data', (d) => process.stderr.write(d));
});

let browser;
try {
  await pronto;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  console.log(`navegador pid ${browser.process?.()?.pid ?? '?'}`);
  const page = await browser.newPage({ viewport: { width: 2400, height: 1750 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
  await page.goto(`http://127.0.0.1:${PORTA}/?debug=1`);
  await page.waitForFunction(() => window.__hestia, null, { timeout: 180000 });
  await page.evaluate(() => window.__hestia.useUi.setState({ tela: 'editor' }));
  await page.waitForTimeout(3000);
  console.log('aberto', await page.evaluate((t) => { const r = window.__hestia.editor.openFromText(t, 'casa-vitrine.hestia.json'); window.__hestia.useUi.setState({ tela: 'editor' }); return r; }, texto));
  await page.waitForTimeout(8000);

  // PDF: o mesmo do menu Exportar PDF das pranchas
  const b64 = await page.evaluate(async () => {
    const p = window.__hestia.editor.project;
    await (await import('/src/editor/sheetImages.ts')).prepareSheetImages(p);
    const bytes = (await import('/src/editor/sheetActions.ts')).sheetsPdfOf(p, 'pt');
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  writeFileSync(pdf, Buffer.from(b64, 'base64'));
  console.log('PDF', pdf);

  const folhas = await page.evaluate(() => (window.__hestia.editor.project.sheets ?? []).map((s) => ({ id: s.id, number: s.number })));
  let i = 1;
  for (const f of folhas) {
    await page.evaluate(async (id) => (await import('/src/editor/viewTabActions.ts')).activateView({ kind: 'sheet', sheetId: id }), f.id);
    await page.waitForTimeout(6000);
    await page.evaluate(() => window.__hestia.editor.zoomExtents?.());
    await page.waitForTimeout(4000);
    const nome = path.join(saida, `doc-${String(i).padStart(2, '0')}-${f.number}.png`);
    await page.locator('.sheet-stage').first().screenshot({ path: nome });
    console.log('PNG', nome);
    i++;
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  try { process.kill(-vite.pid, 'SIGTERM'); } catch { /* já saiu */ }
  try { process.kill(vite.pid, 'SIGTERM'); } catch { /* já saiu */ }
}
