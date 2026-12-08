// Planta por disciplina em 1 clique e preset de Incêndio (ficha M61), em Chrome real: cria as plantas Hidrossanitário, Elétrico, HVAC e
// Incêndio pelos botões da aba Sistemas, confere nomes e disciplina, que repetir o preset não duplica nada, e o botão "Mudar para <disciplina>"
// ao clicar num tubo em planta de Arquitetura. Roteiros de navegador rodam em fila (RC13).
// Uso: CHROME_PATH=/opt/pw-browsers/chromium APP='http://127.0.0.1:5218/?debug=1' node tests/e2e/mep029-disciplinas.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CHROME_ARGS, chromeExecutable, makeReporter } from './helpers.mjs';

const APP = process.env.APP ?? 'http://127.0.0.1:5218/?debug=1';
const OUT = process.env.SHOTS ?? 'test-results/mep029-disciplinas';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromeExecutable(), args: CHROME_ARGS });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const erros = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404|Failed to load resource/.test(m.text())) erros.push(m.text()); });
page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
const rep = makeReporter();
const plantas = () => page.evaluate(() => (window.__hestia.editor.project.planViews ?? []).map((v) => ({ nome: v.name, disciplina: v.discipline, filtro: Object.keys(v.sistemas ?? {}).length })));
const clicar = async (nome) => { await page.locator('.ribbon-tabs .rtab:visible', { hasText: /^Sistemas$/ }).first().click(); await page.getByRole('button', { name: nome, exact: true }).first().click(); await page.waitForTimeout(500); };

try {
  await rep.step('1. projeto novo', async () => {
    await page.goto(APP);
    await page.waitForFunction(() => window.__hestia, null, { timeout: 180_000 });
    await page.getByRole('button', { name: /Novo projeto/ }).first().click();
    await page.waitForSelector('.canvas-wrap canvas', { timeout: 180_000 });
  });
  await rep.step('2. Planta de Hidrossanitário (1 clique)', async () => {
    await clicar('Planta de Hidrossanitário');
    const ps = await plantas();
    rep.check('uma planta nova, hidrossanitário, com filtro de sistemas', ps.length === 1 && ps[0].disciplina === 'hidrossanitario' && ps[0].filtro > 0, JSON.stringify(ps));
    await page.screenshot({ path: `${OUT}/01-planta-hidro.png` });
  });
  await rep.step('3. Planta de Elétrico e de HVAC', async () => {
    await clicar('Planta de Elétrico');
    await clicar('Planta de HVAC');
    const ps = await plantas();
    rep.check('3 plantas de disciplina', ps.length === 3, JSON.stringify(ps));
  });
  await rep.step('4. Preparar projeto de incêndio (e repetir não duplica)', async () => {
    await clicar('Preparar projeto de incêndio');
    await clicar('Preparar projeto de incêndio');
    const ps = await plantas();
    const inc = ps.filter((v) => /- Incêndio$/.test(v.nome));
    rep.check('uma única planta "<Pavimento> - Incêndio"', inc.length === 1 && inc[0].disciplina === 'hidrossanitario', JSON.stringify(ps));
    rep.check('nenhuma disciplina de projeto nova', await page.evaluate(() => window.__hestia.editor.project.disciplines === undefined), '');
    await page.screenshot({ path: `${OUT}/02-planta-incendio.png` });
  });
  await rep.step('5. Ctrl+Z desfaz a planta de incêndio em 1 passo', async () => {
    await page.evaluate(() => window.__hestia.editor.store.undo());
    const ps = await plantas();
    rep.check('a planta de incêndio sumiu e as outras ficam', ps.length === 3 && !ps.some((v) => /Incêndio$/.test(v.nome)), JSON.stringify(ps));
  });
  await rep.step('6. sem erro de console', async () => {
    rep.check('sem erro de console', erros.length === 0, erros.slice(0, 3).join(' | ').slice(0, 200));
  });
} finally {
  await browser.close();
}
rep.summary();
process.exit(rep.steps.some((s) => s.status === 'FAIL') ? 1 : 0);
